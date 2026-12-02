import { describe, expect, it } from "vitest";
import { sanitizeChatMarkdown } from "./SafeMarkdown";

describe("sanitizeChatMarkdown", () => {
  it("fecha $ ímpar no streaming", () => {
    const out = sanitizeChatMarkdown("área $x^2", { streaming: true });
    expect(out.endsWith("…")).toBe(true);
  });

  it("remove script tags", () => {
    const out = sanitizeChatMarkdown('ok <script>alert(1)</script> fim');
    expect(out).not.toContain("<script");
    expect(out).toContain("ok");
  });
});
