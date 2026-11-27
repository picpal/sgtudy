import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

/* OpenAI 어댑터 — 공통 구조화 호출(Responses API·strict·effort low·store false)의 요청 모양과 실패 매핑. 실제 호출 없음 */
vi.mock("server-only", () => ({}));
const parse = vi.fn();
vi.mock("openai", () => {
  class APIError extends Error { constructor(public status: number) { super("x"); } }
  class OpenAI { static APIError = APIError; responses = { parse }; }
  return { default: OpenAI };
});
const { openaiStructured } = await import("./openai");
const OpenAI = (await import("openai")).default as unknown as { APIError: new (s: number) => Error };

const Out = z.object({ say: z.string() });
const spec = { name: "room_interview_turn", schema: Out, cacheKey: "sgtudy-room-interview", maxTokens: { openai: 2048, anthropic: 4096 }, timeoutMs: 20_000, maxRetries: 1 };
const input = { system: "SYS", messages: [{ role: "user" as const, content: "hi" }] };
beforeEach(() => parse.mockReset());

describe("openaiStructured", () => {
  it("instructions·input·strict text.format(name)·effort low·max_output_tokens(openai 몫)·store false·cache key · 요청 옵션 · 사용량 매핑", async () => {
    parse.mockResolvedValue({ status: "completed", output_parsed: { say: "a" }, model: "gpt-6-luna", usage: { input_tokens: 900, output_tokens: 120, input_tokens_details: { cached_tokens: 800 } } });
    const r = await openaiStructured(spec, input, "gpt-6-luna");
    const [body, opts] = parse.mock.calls[0];
    expect(body).toMatchObject({ model: "gpt-6-luna", instructions: "SYS", input: input.messages, reasoning: { effort: "low" }, max_output_tokens: 2048, store: false, prompt_cache_key: "sgtudy-room-interview" });
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true, name: "room_interview_turn" });
    expect(body.tools).toBeUndefined();
    expect(opts).toEqual({ timeout: 20_000, maxRetries: 1 });
    expect(r).toEqual({ ok: true, output: { say: "a" }, usage: { in: 900, out: 120, cached: 800 }, model: "gpt-6-luna" });
  });
  it("같은 스키마는 형식을 한 번만 만든다", async () => {
    parse.mockResolvedValue({ status: "completed", output_parsed: { say: "a" } });
    await openaiStructured(spec, input, "m");
    await openaiStructured(spec, input, "m");
    expect(parse.mock.calls[0][0].text.format).toBe(parse.mock.calls[1][0].text.format);
  });
  it("배열 길이 고정(length n)이 minItems = maxItems 로 간다", async () => {
    parse.mockResolvedValue({ status: "completed", output_parsed: { rounds: [] } });
    await openaiStructured({ ...spec, name: "room_rounds_draft", schema: z.object({ rounds: z.array(z.object({ t: z.string() })).length(3) }) }, input, "m");
    expect(parse.mock.calls[0][0].text.format.schema.properties.rounds).toMatchObject({ minItems: 3, maxItems: 3 });
  });
  it("잘림(incomplete)·거절(output_parsed null) → 실패(200)", async () => {
    parse.mockResolvedValueOnce({ status: "incomplete", output_parsed: null, incomplete_details: { reason: "max_output_tokens" } });
    expect(await openaiStructured(spec, input, "m")).toEqual({ ok: false, status: 200 });
    parse.mockResolvedValueOnce({ status: "completed", output_parsed: null });
    expect(await openaiStructured(spec, input, "m")).toEqual({ ok: false, status: 200 });
  });
  it("API 오류는 상태 코드만, 그 밖은 undefined", async () => {
    parse.mockRejectedValueOnce(new OpenAI.APIError(429));
    expect(await openaiStructured(spec, input, "m")).toEqual({ ok: false, status: 429 });
    parse.mockRejectedValueOnce(new Error("timeout"));
    expect(await openaiStructured(spec, input, "m")).toEqual({ ok: false, status: undefined });
  });
});
