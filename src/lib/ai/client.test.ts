import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* 기능 호출 → env 로 고른 제공사 어댑터. 기능 코드는 제공사를 모른다(같은 spec·같은 결과 모양). 실제 호출 없음 */
vi.mock("server-only", () => ({}));
const openai = vi.fn();
const anthropic = vi.fn();
vi.mock("./openai", () => ({ openaiStructured: (...a: unknown[]) => openai(...a) }));
vi.mock("./anthropic", () => ({ anthropicStructured: (...a: unknown[]) => anthropic(...a) }));
const { aiCallModel, aiCallRounds, aiCallExplain } = await import("./client");

const ok = (output: unknown) => ({ ok: true, output, usage: { in: 9, out: 3, cached: 1 }, model: "served" });
const msgs = [{ role: "user" as const, content: "hi" }];
const VARS = ["AI_PROVIDER", "AI_PROVIDER_EXPLAIN", "AI_PROVIDER_INTERVIEW", "AI_PROVIDER_ROUNDS", "AI_MODEL_INTERVIEW_ANTHROPIC", "AI_EXPLAIN_MODEL", "AI_INTERVIEW_MODEL"];
beforeEach(() => {
  openai.mockReset().mockResolvedValue(ok({ a: 1 }));
  anthropic.mockReset().mockResolvedValue(ok({ b: 2 }));
  VARS.forEach((v) => vi.stubEnv(v, ""));
});
afterEach(() => vi.unstubAllEnvs());

describe("aiCallModel (인터뷰)", () => {
  it("기본 openai · 2048/4096 · 20s · 재시도 1 · cache key · 결과는 turn 으로", async () => {
    const r = await aiCallModel({ system: "S", messages: msgs, state: {} as never });
    expect(anthropic).not.toHaveBeenCalled();
    const [spec, input, model] = openai.mock.calls[0];
    expect(spec).toMatchObject({ name: "room_interview_turn", cacheKey: "sgtudy-room-interview", maxTokens: { openai: 2048, anthropic: 4096 }, timeoutMs: 20_000, maxRetries: 1 });
    expect(input).toEqual({ system: "S", messages: msgs });
    expect(model).toBe("gpt-6-luna");
    expect(r).toEqual({ ok: true, turn: { a: 1 }, usage: { in: 9, out: 3, cached: 1 }, model: "served" });
  });
  it("AI_PROVIDER_INTERVIEW=anthropic → anthropic 어댑터 · 그 제공사 모델", async () => {
    vi.stubEnv("AI_PROVIDER_INTERVIEW", "anthropic");
    vi.stubEnv("AI_MODEL_INTERVIEW_ANTHROPIC", "claude-sonnet-5-5");
    const r = await aiCallModel({ system: "S", messages: msgs, state: {} as never });
    expect(openai).not.toHaveBeenCalled();
    expect(anthropic.mock.calls[0][2]).toBe("claude-sonnet-5-5");
    expect(r).toMatchObject({ ok: true, turn: { b: 2 } });
  });
  it("실패는 그대로(상태 코드만)", async () => {
    openai.mockResolvedValue({ ok: false, status: 429 });
    expect(await aiCallModel({ system: "S", messages: msgs, state: {} as never })).toEqual({ ok: false, status: 429 });
  });
});

describe("aiCallRounds (회차)", () => {
  const slot = (i: number) => ({ index: i, label: `${i + 1}주차`, startDate: "2026-10-26", endDate: "2026-11-01" });
  it("기본 openai · 배열 길이 = 쓸 회차 수 · 12,000/16,000 · 50s · 재시도 0 · 결과는 output 으로", async () => {
    const r = await aiCallRounds({ system: "R", messages: msgs, state: {} as never, write: [slot(0), slot(1), slot(2)] });
    const [spec, , model] = openai.mock.calls[0];
    expect(spec).toMatchObject({ name: "room_rounds_draft", cacheKey: "sgtudy-room-rounds", maxTokens: { openai: 12_000, anthropic: 16_000 }, timeoutMs: 50_000, maxRetries: 0 });
    expect(spec.schema.safeParse({ rounds: [] }).success).toBe(false);
    expect(model).toBe("gpt-6-luna");
    expect(r).toEqual({ ok: true, output: { a: 1 }, usage: { in: 9, out: 3, cached: 1 }, model: "served" });
  });
  it("남은 시간 timeoutMs 를 넘긴다 · 같은 n 은 같은 스키마", async () => {
    await aiCallRounds({ system: "R", messages: msgs, state: {} as never, write: [slot(25)], timeoutMs: 20_000 });
    await aiCallRounds({ system: "R", messages: msgs, state: {} as never, write: [slot(24)] });
    expect(openai.mock.calls[0][0].timeoutMs).toBe(20_000);
    expect(openai.mock.calls[0][0].schema).toBe(openai.mock.calls[1][0].schema);
  });
  it("전역 AI_PROVIDER=anthropic 이면 회차도 anthropic", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    await aiCallRounds({ system: "R", messages: msgs, state: {} as never, write: [slot(0)] });
    expect(anthropic).toHaveBeenCalledOnce();
    expect(anthropic.mock.calls[0][2]).toBe("claude-opus-5-5");
  });
});

describe("aiCallExplain (용어 해설)", () => {
  it("기본 anthropic · 1500/4000 · 25s · 재시도 0 · term 은 넘기지 않는다", async () => {
    const r = await aiCallExplain({ system: "E", messages: msgs, term: "x" });
    expect(openai).not.toHaveBeenCalled();
    const [spec, input, model] = anthropic.mock.calls[0];
    expect(spec).toMatchObject({ name: "term_explain", cacheKey: "sgtudy-term-explain", maxTokens: { openai: 1500, anthropic: 4000 }, timeoutMs: 25_000, maxRetries: 0 });
    expect(input).toEqual({ system: "E", messages: msgs });
    expect(model).toBe("claude-opus-5-5");
    expect(r).toEqual({ ok: true, output: { b: 2 }, usage: { in: 9, out: 3, cached: 1 }, model: "served" });
  });
  it("AI_PROVIDER_EXPLAIN=openai → openai 어댑터 · gpt-6-luna(옛 AI_EXPLAIN_MODEL 은 anthropic 전용이라 무시)", async () => {
    vi.stubEnv("AI_PROVIDER_EXPLAIN", "openai");
    vi.stubEnv("AI_EXPLAIN_MODEL", "claude-haiku-5-5");
    await aiCallExplain({ system: "E", messages: msgs, term: "x" });
    expect(openai.mock.calls[0][2]).toBe("gpt-6-luna");
  });
});
