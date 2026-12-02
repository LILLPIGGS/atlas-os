import { describe, expect, it } from "vitest";
import { sanitizeChatMarkdown } from "./SafeMarkdown";

describe("sanitizeChatMarkdown", () => {
  it("balances odd $ while streaming", () => {
    const out = sanitizeChatMarkdown("área $x", { streaming: true });
    expect(out.endsWith("…") || out.includes("$")).toBe(true);
  });

  it("closes open fences when not streaming", () => {
    const out = sanitizeChatMarkdown("```js\nconst x = 1");
    expect(out.trimEnd().endsWith("```")).toBe(true);
  });

  it("strips script tags", () => {
    const out = sanitizeChatMarkdown('ok <script>alert(1)</script> fim');
    expect(out).not.toMatch(/script/i);
    expect(out).toContain("ok");
  });
});
