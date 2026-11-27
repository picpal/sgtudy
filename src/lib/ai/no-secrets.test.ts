import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/* 키·관리자 권한 경계 — 정적 검사 */
const root = path.resolve(__dirname, "../../..");
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|mts)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}
const SDK = /from "(openai|@anthropic-ai\/sdk)(\/[^"]*)?"/;
const src = (rel: string) => files(path.join(root, rel)).map((p) => [path.relative(root, p), readFileSync(p, "utf8")] as const);

describe("AI 인터뷰 — 키·SDK·관리자 클라이언트 경계", () => {
  it("클라이언트 코드(src/components·src/app/rooms·src/app/my-study)에 AI 키 이름·SDK 없음", () => {
    for (const [f, s] of [...src("src/components"), ...src("src/app/rooms"), ...src("src/app/my-study")]) {
      expect(/OPENAI_API_KEY|ANTHROPIC_API_KEY/.test(s), f).toBe(false);
      expect(SDK.test(s), f).toBe(false);
    }
  });
  it("src/lib/ai·src/app/api/rooms 는 createAdminClient·service_role 을 쓰지 않는다", () => {
    for (const [f, s] of [...src("src/lib/ai"), ...src("src/app/api/rooms")]) {
      expect(/createAdminClient|service_role|SERVICE_ROLE/.test(s), f).toBe(false);
    }
  });
  it("SDK 를 실제로 부르는 파일은 server-only", () => {
    const users = src("src/lib/ai").filter(([, s]) => SDK.test(s));
    expect(users.map(([f]) => path.basename(f)).sort()).toEqual(["anthropic.ts", "openai.ts"]);
    for (const [f, s] of users) expect(s.startsWith('import "server-only"'), f).toBe(true);
  });
});
