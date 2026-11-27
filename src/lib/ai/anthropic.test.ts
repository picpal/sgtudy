import { beforeEach, describe, expect, it, vi } from "vitest";

/* Anthropic 어댑터 경계(용어 해설) — 요청 모양과 실패 매핑. 실제 호출 없음 */
vi.mock("server-only", () => ({}));
const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error { constructor(public status: number) { super("x"); } }
  class Anthropic { static APIError = APIError; beta = { messages: { create } }; }
  return { default: Anthropic };
});
const { anthropicCallExplain } = await import("./anthropic");
const Anthropic = (await import("@anthropic-ai/sdk")).default as unknown as { APIError: new (s: number) => Error };

const input = { system: "S", messages: [{ role: "user" as const, content: "x" }], term: "x" };
const text = (t: string) => ({ type: "text", text: t });
const done = (o: object = {}) => ({ stop_reason: "end_turn", content: [text('{"kind":"term"}')], model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, ...o });
beforeEach(() => {
  create.mockReset();
  vi.stubEnv("AI_EXPLAIN_MODEL", "");
});

describe("anthropicCallExplain", () => {
  it("기본 모델 claude-opus-5-5 · system · effort low · JSON 출력 형식 · 거절 시 서버 폴백 · 25s · 재시도 없음", async () => {
    create.mockResolvedValue(done());
    const r = await anthropicCallExplain(input);
    const [body, opts] = create.mock.calls[0];
    expect(body).toMatchObject({ model: "claude-opus-5-5", system: "S", messages: input.messages, output_config: { effort: "low" }, fallbacks: "default", betas: ["server-side-fallback-2026-07-01"] });
    expect(body.output_config.format).toMatchObject({ type: "json_schema" });
    expect(body.output_config.format.parse).toBeUndefined(); // 직렬화될 객체엔 SDK 파서 함수를 넣지 않는다
    expect(body.output_config.format.schema.required).toEqual(["kind", "term", "oneLiner", "inContext", "points", "related"]);
    expect(body.thinking).toBeUndefined(); // Opus 5.5 는 disabled 가 400 — 보내지 않는다
    expect(body.tools).toBeUndefined();
    expect(opts).toEqual({ timeout: 25_000, maxRetries: 0 });
    expect(r).toEqual({ ok: true, output: { kind: "term" }, usage: { in: 10, out: 5, cached: 0 }, model: "claude-opus-5-5" });
  });
  it("사용량: in 은 캐시 읽기·쓰기를 포함한 전체 입력(OpenAI 어댑터와 같은 뜻), cached 는 캐시 읽기", async () => {
    create.mockResolvedValue(done({ usage: { input_tokens: 100, output_tokens: 40, cache_read_input_tokens: 800, cache_creation_input_tokens: 50 } }));
    expect(await anthropicCallExplain(input)).toMatchObject({ ok: true, usage: { in: 950, out: 40, cached: 800 } });
  });
  it("AI_EXPLAIN_MODEL 로 모델을 바꾼다", async () => {
    vi.stubEnv("AI_EXPLAIN_MODEL", "claude-haiku-5-5");
    create.mockResolvedValue(done());
    await anthropicCallExplain(input);
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-5-5");
  });
  it("폴백: 마지막 fallback 블록 뒤 글만 JSON 으로 읽는다(앞 모델의 거절 문장은 버림)", async () => {
    create.mockResolvedValue(done({ model: "claude-opus-5", content: [text("I can't help with that."), { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-5" } }, text('{"kind":'), text('"term"}')] }));
    expect(await anthropicCallExplain(input)).toMatchObject({ ok: true, output: { kind: "term" }, model: "claude-opus-5" });
  });
  it("잘림(max_tokens)·거절(refusal)·JSON 아님 → 실패(200)", async () => {
    create.mockResolvedValueOnce(done({ stop_reason: "max_tokens" }));
    expect(await anthropicCallExplain(input)).toEqual({ ok: false, status: 200 });
    create.mockResolvedValueOnce(done({ stop_reason: "refusal" }));
    expect(await anthropicCallExplain(input)).toEqual({ ok: false, status: 200 });
    create.mockResolvedValueOnce(done({ content: [text("not json")] }));
    expect(await anthropicCallExplain(input)).toEqual({ ok: false, status: 200 });
  });
  it("API 오류는 상태 코드만, 그 밖(타임아웃·JSON 오류)은 undefined", async () => {
    create.mockRejectedValueOnce(new Anthropic.APIError(429));
    expect(await anthropicCallExplain(input)).toEqual({ ok: false, status: 429 });
    create.mockRejectedValueOnce(new Error("timeout"));
    expect(await anthropicCallExplain(input)).toEqual({ ok: false, status: undefined });
  });
});
