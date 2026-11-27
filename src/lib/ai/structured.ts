import type { z } from "zod";
import type { Usage } from "./interview";
import type { ChatInput } from "./prompt";

/* 제공사 공통 구조화 호출 — 기능 코드(client.ts)는 이 모양만 안다. 순수 타입 모듈(키·SDK 없음) */

export type AiFeature = "explain" | "interview" | "rounds";
export type AiProvider = "openai" | "anthropic";

export type StructuredSpec = {
  /** 출력 형식 이름(OpenAI text.format.name) */
  name: string;
  schema: z.ZodType;
  /** OpenAI prompt_cache_key */
  cacheKey: string;
  /** 출력 상한 — 두 제공사 모두 추론(thinking) 토큰을 포함해 센다. Anthropic Opus 는 thinking 을 끌 수 없어 더 넉넉히 */
  maxTokens: Record<AiProvider, number>;
  timeoutMs: number;
  maxRetries: number;
};
export type StructuredInput = { system: string; messages: ChatInput[] };
/** 실패(타임아웃·429·5xx·거절·잘림·파싱 실패)는 상태 코드만 — 원문 메시지는 밖으로 내지 않는다. 200 = 응답은 왔지만 쓸 수 없음 */
export type StructuredResult = { ok: true; output: unknown; usage: Usage; model: string } | { ok: false; status?: number };
export type StructuredCall = (spec: StructuredSpec, input: StructuredInput, model: string) => Promise<StructuredResult>;
