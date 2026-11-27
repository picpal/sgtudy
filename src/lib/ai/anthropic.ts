import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { StructuredCall } from "./structured";

/*
 * Anthropic 어댑터. 비스트리밍 · JSON 스키마 출력(output_config.format) · effort low · 도구 없음.
 * Opus 5.5 는 thinking 을 끌 수 없어(disabled 는 400) effort 로 깊이만 줄인다. max_tokens 는 thinking 을 포함한다.
 * fallbacks "default": 안전 분류기가 거절하면 서버가 같은 요청을 다른 모델로 다시 돌린다(사용자는 503 대신 결과를 받는다).
 * 프롬프트 캐시(cache_control)는 붙이지 않는다 — 해설 system 은 캐시 최소 길이에 못 미친다.
 */

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));

// parse() 대신 create() — parse 는 폴백 응답의 모든 text 블록(앞 모델의 거절 문장 포함)을 JSON 으로 읽다 던져, 성공한 폴백을 실패로 만든다.
// 스키마만 보내고(SDK 가 API 가 못 받는 제약을 걷어 낸 판), 모양 검사는 기능 쪽(run*) 의 safeParse 가 한다
const formats = new WeakMap<z.ZodType, { type: "json_schema"; schema: Record<string, unknown> }>();
const formatFor = (schema: z.ZodType) => {
  let f = formats.get(schema);
  if (!f) formats.set(schema, (f = { type: "json_schema", schema: betaZodOutputFormat(schema).schema }));
  return f;
};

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

export const anthropicStructured: StructuredCall = async (spec, input, model) => {
  try {
    const res = await getClient().beta.messages.create(
      {
        model,
        max_tokens: spec.maxTokens.anthropic,
        system: input.system,
        messages: input.messages,
        output_config: { effort: "low", format: formatFor(spec.schema) },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { timeout: spec.timeoutMs, maxRetries: spec.maxRetries },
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
