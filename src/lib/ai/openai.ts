import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import type { StructuredCall } from "./structured";

/*
 * OpenAI 어댑터. Responses API · 비스트리밍 · Structured Outputs(strict, zodTextFormat) · reasoning effort low · 도구 없음 ·
 * store:false(응답을 OpenAI 쪽 대화 상태로 남기지 않는다). 잘림(status incomplete)·거절(output_parsed 없음)은 실패 200.
 * 클라이언트 인스턴스는 하나 — 기능마다 다른 timeout·maxRetries 는 요청 옵션으로 넘긴다.
 */

let client: OpenAI | null = null;
const getClient = () => (client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY }));

const formats = new WeakMap<z.ZodType, ReturnType<typeof zodTextFormat>>();
const formatFor = (schema: z.ZodType, name: string) => {
  let f = formats.get(schema);
  if (!f) formats.set(schema, (f = zodTextFormat(schema, name)));
  return f;
};

export const openaiStructured: StructuredCall = async (spec, input, model) => {
  try {
    const res = await getClient().responses.parse(
      {
        model,
        instructions: input.system, // 요청마다 같은 바이트 — 앞부분 자동 프롬프트 캐시
        input: input.messages,
        text: { format: formatFor(spec.schema, spec.name) },
        reasoning: { effort: "low" },
        max_output_tokens: spec.maxTokens.openai,
        store: false,
        prompt_cache_key: spec.cacheKey,
      },
      { timeout: spec.timeoutMs, maxRetries: spec.maxRetries },
    );
    if (res.status !== "completed" || !res.output_parsed) return { ok: false, status: 200 };
    const u = res.usage;
    return { ok: true, output: res.output_parsed, usage: { in: u?.input_tokens ?? 0, out: u?.output_tokens ?? 0, cached: u?.input_tokens_details?.cached_tokens ?? 0 }, model: res.model ?? model };
  } catch (e) {
    // 상태 코드만 남긴다(RateLimitError 429 · 5xx · 타임아웃/연결 = undefined · 파싱 실패 = undefined)
    return { ok: false, status: e instanceof OpenAI.APIError ? e.status : undefined };
  }
};
