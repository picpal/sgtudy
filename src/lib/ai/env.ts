import "server-only";

/* AI 기능(방 만들기 인터뷰·회차 = OpenAI, 용어 해설 = Anthropic)의 서버 env. 키는 서버에만 — 클라이언트에는 aiEnabled 불리언만 간다 */

/** OpenAI 공식 모델 문서(developers.openai.com/api/docs/models/gpt-6-luna, 2026-10-23 확인)의 ID */
export const DEFAULT_AI_MODEL = "gpt-6-luna";

/** 로컬·E2E: 키 없이 대본(interview-mock) 으로 응답 */
export const aiMock = () => process.env.AI_INTERVIEW_MOCK === "1";

export const aiModel = () => process.env.AI_INTERVIEW_MODEL?.trim() || DEFAULT_AI_MODEL;

/** 키와 모델이 있거나 목 모드면 세그먼트를 그린다. 아니면 지금 화면 그대로 */
export const aiInterviewEnabled = () => (!!process.env.OPENAI_API_KEY?.trim() && !!aiModel()) || aiMock();

/** 용어 해설은 Anthropic(anthropic.ts) — 모델 ID 는 claude-api 스킬 모델 표(2026-11-03)의 기본 모델 */
export const DEFAULT_EXPLAIN_MODEL = "claude-opus-5-5";

export const explainModel = () => process.env.AI_EXPLAIN_MODEL?.trim() || DEFAULT_EXPLAIN_MODEL;

/** 용어 해설 — Anthropic 키(또는 목 모드) + 끄기 스위치 AI_EXPLAIN_OFF=1 */
export const aiExplainEnabled = () => (!!process.env.ANTHROPIC_API_KEY?.trim() || aiMock()) && process.env.AI_EXPLAIN_OFF !== "1";
