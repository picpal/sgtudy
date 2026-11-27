import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* 기능별 AI 제공사·모델·켜짐 — env 해석 */
vi.mock("server-only", () => ({}));
const { aiProvider, aiModelFor, aiEnabled, aiInterviewEnabled, aiRoundsEnabled, aiExplainEnabled } = await import("./env");

const VARS = ["AI_PROVIDER", "AI_PROVIDER_EXPLAIN", "AI_PROVIDER_INTERVIEW", "AI_PROVIDER_ROUNDS", "AI_MODEL_EXPLAIN_ANTHROPIC", "AI_MODEL_EXPLAIN_OPENAI", "AI_MODEL_INTERVIEW_OPENAI", "AI_MODEL_INTERVIEW_ANTHROPIC", "AI_MODEL_ROUNDS_OPENAI", "AI_MODEL_ROUNDS_ANTHROPIC", "AI_EXPLAIN_MODEL", "AI_INTERVIEW_MODEL", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "AI_INTERVIEW_MOCK", "AI_EXPLAIN_OFF"];
beforeEach(() => VARS.forEach((v) => vi.stubEnv(v, "")));
afterEach(() => vi.unstubAllEnvs());

describe("aiProvider", () => {
  it("기본값: explain=anthropic, interview·rounds=openai", () => {
    expect([aiProvider("explain"), aiProvider("interview"), aiProvider("rounds")]).toEqual(["anthropic", "openai", "openai"]);
  });
  it("전역 AI_PROVIDER 가 기본값을 덮고, 기능별 AI_PROVIDER_<기능> 이 전역을 덮는다", () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    expect([aiProvider("explain"), aiProvider("interview"), aiProvider("rounds")]).toEqual(["anthropic", "anthropic", "anthropic"]);
    vi.stubEnv("AI_PROVIDER_ROUNDS", "openai");
    expect(aiProvider("rounds")).toBe("openai");
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_PROVIDER_EXPLAIN", " Anthropic ");
    expect([aiProvider("explain"), aiProvider("interview")]).toEqual(["anthropic", "openai"]);
  });
  it("모르는 값은 없는 셈(다음 단계로)", () => {
    vi.stubEnv("AI_PROVIDER_INTERVIEW", "gemini");
    vi.stubEnv("AI_PROVIDER", "anthropic");
    expect(aiProvider("interview")).toBe("anthropic");
    vi.stubEnv("AI_PROVIDER", "x");
    expect(aiProvider("interview")).toBe("openai");
  });
});

describe("aiModelFor", () => {
  it("기본: openai=gpt-6-luna, anthropic=claude-opus-5-5", () => {
    expect(aiModelFor("interview", "openai")).toBe("gpt-6-luna");
    expect(aiModelFor("rounds", "anthropic")).toBe("claude-opus-5-5");
    expect(aiModelFor("explain", "anthropic")).toBe("claude-opus-5-5");
  });
  it("AI_MODEL_<기능>_<제공사> 가 가장 먼저", () => {
    vi.stubEnv("AI_MODEL_ROUNDS_ANTHROPIC", "claude-sonnet-5-5");
    vi.stubEnv("AI_MODEL_EXPLAIN_OPENAI", "gpt-6-sol");
    expect(aiModelFor("rounds", "anthropic")).toBe("claude-sonnet-5-5");
    expect(aiModelFor("interview", "anthropic")).toBe("claude-opus-5-5");
    expect(aiModelFor("explain", "openai")).toBe("gpt-6-sol");
  });
  it("옛 변수 호환 — 그 변수가 원래 가리키던 제공사에만: AI_EXPLAIN_MODEL=anthropic 해설, AI_INTERVIEW_MODEL=openai 인터뷰·회차", () => {
    vi.stubEnv("AI_EXPLAIN_MODEL", "claude-haiku-5-5");
    vi.stubEnv("AI_INTERVIEW_MODEL", "gpt-6-sol");
    expect(aiModelFor("explain", "anthropic")).toBe("claude-haiku-5-5");
    expect(aiModelFor("explain", "openai")).toBe("gpt-6-luna");
    expect([aiModelFor("interview", "openai"), aiModelFor("rounds", "openai")]).toEqual(["gpt-6-sol", "gpt-6-sol"]);
    expect(aiModelFor("interview", "anthropic")).toBe("claude-opus-5-5");
    vi.stubEnv("AI_MODEL_EXPLAIN_ANTHROPIC", "claude-opus-5");
    expect(aiModelFor("explain", "anthropic")).toBe("claude-opus-5");
  });
});

describe("켜짐 — 고른 제공사의 키(또는 목)", () => {
  it("기본 제공사: 해설은 Anthropic 키, 인터뷰·회차는 OpenAI 키", () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    expect([aiInterviewEnabled(), aiRoundsEnabled(), aiExplainEnabled()]).toEqual([true, true, false]);
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    expect([aiInterviewEnabled(), aiRoundsEnabled(), aiExplainEnabled()]).toEqual([false, false, true]);
  });
  it("제공사를 바꾸면 그 제공사의 키를 본다", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    vi.stubEnv("AI_PROVIDER_INTERVIEW", "anthropic");
    vi.stubEnv("AI_PROVIDER_EXPLAIN", "openai");
    expect([aiEnabled("interview"), aiEnabled("rounds"), aiEnabled("explain")]).toEqual([true, false, false]);
  });
  it("목 모드면 키 없이 켜짐 · AI_EXPLAIN_OFF=1 은 해설만 끔", () => {
    vi.stubEnv("AI_INTERVIEW_MOCK", "1");
    expect([aiInterviewEnabled(), aiRoundsEnabled(), aiExplainEnabled()]).toEqual([true, true, true]);
    vi.stubEnv("AI_EXPLAIN_OFF", "1");
    expect([aiInterviewEnabled(), aiRoundsEnabled(), aiExplainEnabled()]).toEqual([true, true, false]);
  });
  it("공백뿐인 키는 없는 셈", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "  ");
    expect(aiExplainEnabled()).toBe(false);
  });
});
