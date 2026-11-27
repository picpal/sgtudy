import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { explainModel } from "./env";
import type { CallExplain } from "./explain/explain";
import { ExplainOut } from "./explain/schema";

/*
 * 용어 해설의 실제 모델 호출(Anthropic). 인터뷰·회차는 client.ts(OpenAI) 그대로.
 * Opus 5.5 는 thinking 을 끌 수 없어(disabled 는 400) effort low 로 깊이만 줄인다. max_tokens 는 thinking 을 포함 — 출력 ≈450 보다 넉넉히.
 * fallbacks "default": 안전 분류기가 거절하면 서버가 같은 요청을 다른 모델로 다시 돌린다(사용자는 503 대신 해설을 받는다).
 * 실패(타임아웃·429·5xx·거절·잘림·파싱 실패)는 { ok:false, status } — 라우트가 503 으로 바꾸고, 원문 메시지는 밖으로 내지 않는다.
 * system 은 ≈1k 토큰이라 캐시 최소 길이에 못 미친다 — cache_control 을 붙이지 않는다.
 */

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));

// parse() 대신 create() — parse 는 폴백 응답의 모든 text 블록(앞 모델의 거절 문장 포함)을 JSON 으로 읽다 던져, 성공한 폴백을 실패로 만든다.
// 스키마만 보내고, 모양 검사는 runExplain 의 ExplainOut.safeParse 가 한다
const FORMAT = { type: "json_schema" as const, schema: betaZodOutputFormat(ExplainOut).schema };

/** 마지막 fallback 블록 뒤(= 응답을 끝낸 모델)의 text 만 이어 JSON 으로. 없거나 깨지면 undefined */
function finalJson(content: Anthropic.Beta.BetaContentBlock[]): unknown {
  const start = content.findLastIndex((b) => b.type === "fallback") + 1;
  const raw = content.slice(start).flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 25s · 재시도 없음(라우트 maxDuration 30 안) */
export const anthropicCallExplain: CallExplain = async ({ system, messages }) => {
  const model = explainModel();
  try {
    const res = await getClient().beta.messages.create(
      {
        model,
        max_tokens: 4000,
        system,
        messages,
        output_config: { effort: "low", format: FORMAT },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { timeout: 25_000, maxRetries: 0 },
    );
    const output = res.stop_reason === "end_turn" ? finalJson(res.content) : undefined;
    if (output === undefined) return { ok: false, status: 200 }; // 잘림·거절·JSON 아님
    const u = res.usage;
    const cached = u.cache_read_input_tokens ?? 0;
    return { ok: true, output, usage: { in: u.input_tokens + cached + (u.cache_creation_input_tokens ?? 0), out: u.output_tokens, cached }, model: res.model ?? model };
  } catch (e) {
    return { ok: false, status: e instanceof Anthropic.APIError ? e.status : undefined };
  }
};
