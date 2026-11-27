import "server-only";
import type { AiFeature, AiProvider } from "./structured";

/* AI 기능별 제공사·모델·켜짐을 고르는 서버 env. 키는 서버에만 — 클라이언트에는 켜짐 불리언만 간다 */

/** 아무 env 도 없을 때 — 해설은 Anthropic, 인터뷰·회차는 OpenAI */
const DEFAULT_PROVIDER: Record<AiFeature, AiProvider> = { explain: "anthropic", interview: "openai", rounds: "openai" };

/**
 * openai: 공식 모델 문서(developers.openai.com/api/docs/models/gpt-6-luna, 2026-10-23 확인)의 ID.
 * anthropic: claude-api 스킬 모델 표(2026-11-03)의 기본 모델
 */
const DEFAULT_MODEL: Record<AiProvider, string> = { openai: "gpt-6-luna", anthropic: "claude-opus-5-5" };

const KEY_ENV: Record<AiProvider, string> = { openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY" };

/** 기능×제공사 env 가 생기기 전 이름 — 원래 가리키던 제공사에만 적용한다(다른 제공사에 모델 ID 를 보내지 않게) */
const LEGACY_MODEL_ENV: Partial<Record<`${AiFeature}:${AiProvider}`, string>> = {
  "explain:anthropic": "AI_EXPLAIN_MODEL",
  "interview:openai": "AI_INTERVIEW_MODEL",
  "rounds:openai": "AI_INTERVIEW_MODEL",
};

const env = (name: string) => process.env[name]?.trim() || undefined;
const asProvider = (v: string | undefined): AiProvider | undefined => {
  const p = v?.toLowerCase();
  return p === "openai" || p === "anthropic" ? p : undefined;
};

/** 로컬·E2E: 키 없이 대본(*-mock.ts) 으로 응답 */
export const aiMock = () => process.env.AI_INTERVIEW_MOCK === "1";

/** AI_PROVIDER_<기능> → AI_PROVIDER → 기본값. 모르는 값은 없는 셈 */
export const aiProvider = (f: AiFeature): AiProvider =>
  asProvider(env(`AI_PROVIDER_${f.toUpperCase()}`)) ?? asProvider(env("AI_PROVIDER")) ?? DEFAULT_PROVIDER[f];

/** AI_MODEL_<기능>_<제공사> → 옛 변수(맞는 제공사만) → 제공사 기본 모델 */
export const aiModelFor = (f: AiFeature, p: AiProvider): string => {
  const legacy = LEGACY_MODEL_ENV[`${f}:${p}`];
  return env(`AI_MODEL_${f.toUpperCase()}_${p.toUpperCase()}`) ?? (legacy && env(legacy)) ?? DEFAULT_MODEL[p];
};

/** 고른 제공사의 키가 있거나 목 모드면 켜짐. 아니면 그 기능은 숨김(지금 화면 그대로) */
export const aiEnabled = (f: AiFeature) => aiMock() || !!env(KEY_ENV[aiProvider(f)]);

export const aiInterviewEnabled = () => aiEnabled("interview");
export const aiRoundsEnabled = () => aiEnabled("rounds");
/** 용어 해설 — 끄기 스위치 AI_EXPLAIN_OFF=1 */
export const aiExplainEnabled = () => aiEnabled("explain") && process.env.AI_EXPLAIN_OFF !== "1";
