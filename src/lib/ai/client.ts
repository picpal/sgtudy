import "server-only";
import { anthropicStructured } from "./anthropic";
import { aiModelFor, aiProvider } from "./env";
import type { CallExplain } from "./explain/explain";
import { ExplainOut } from "./explain/schema";
import type { CallModel } from "./interview";
import { openaiStructured } from "./openai";
import type { CallRounds } from "./rounds/rounds";
import { roundsModelFor } from "./rounds/schema";
import { ModelTurn } from "./schema";
import type { AiFeature, AiProvider, StructuredCall, StructuredInput, StructuredSpec } from "./structured";

/* 기능별 실제 모델 호출 — env(AI_PROVIDER*, AI_MODEL_*) 로 고른 제공사 어댑터에 같은 spec 을 넘긴다 */

const ADAPTERS: Record<AiProvider, StructuredCall> = { openai: openaiStructured, anthropic: anthropicStructured };

const call = (f: AiFeature, spec: StructuredSpec, input: StructuredInput) => {
  const p = aiProvider(f);
  return ADAPTERS[p](spec, input, aiModelFor(f, p));
};

/** 인터뷰 한 턴 — 출력 ≈300 토큰 · 20s · 재시도 1 */
const TURN: StructuredSpec = { name: "room_interview_turn", schema: ModelTurn, cacheKey: "sgtudy-room-interview", maxTokens: { openai: 2048, anthropic: 4096 }, timeoutMs: 20_000, maxRetries: 1 };
export const aiCallModel: CallModel = async ({ system, messages }) => {
  const r = await call("interview", TURN, { system, messages });
  return r.ok ? { ok: true, turn: r.output, usage: r.usage, model: r.model } : r;
};

/**
 * 회차 초안 — 26회차 ≈ 6k 토큰 + 추론 · 50초 · 재시도 없음(라우트 maxDuration 60 안).
 * 출력 배열 길이를 쓸 회차 수로 못박는다 — 스키마가 n 마다 달라 n 별로 한 번 만들어 둔다(어댑터가 스키마별로 형식을 캐시)
 */
const roundsSchemas = new Map<number, ReturnType<typeof roundsModelFor>>();
const roundsSchema = (n: number) => {
  let s = roundsSchemas.get(n);
  if (!s) roundsSchemas.set(n, (s = roundsModelFor(n)));
  return s;
};
export const aiCallRounds: CallRounds = async ({ system, messages, write, timeoutMs }) => {
  const spec: StructuredSpec = { name: "room_rounds_draft", schema: roundsSchema(write.length), cacheKey: "sgtudy-room-rounds", maxTokens: { openai: 12_000, anthropic: 16_000 }, timeoutMs: timeoutMs ?? 50_000, maxRetries: 0 };
  return call("rounds", spec, { system, messages });
};

/** 용어 해설 — 출력 ≈450 · 25s · 재시도 없음(라우트 maxDuration 30 안) */
const EXPLAIN: StructuredSpec = { name: "term_explain", schema: ExplainOut, cacheKey: "sgtudy-term-explain", maxTokens: { openai: 1500, anthropic: 4000 }, timeoutMs: 25_000, maxRetries: 0 };
export const aiCallExplain: CallExplain = ({ system, messages }) => call("explain", EXPLAIN, { system, messages });
