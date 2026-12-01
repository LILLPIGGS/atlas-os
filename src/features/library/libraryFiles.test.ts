import { describe, expect, it } from "vitest";
import { looksLikeHttpUrl, looksLikeLocalPath } from "./libraryFiles";

describe("libraryFiles path helpers", () => {
  it("detecta URLs http(s)", () => {
    expect(looksLikeHttpUrl("https://example.com/a.pdf")).toBe(true);
    expect(looksLikeHttpUrl("http://localhost/x")).toBe(true);
    expect(looksLikeHttpUrl("C:\\Users\\a\\b.pdf")).toBe(false);
  });

  it("detecta caminhos locais Windows/Unix e aspas", () => {
    expect(looksLikeLocalPath('C:\\Users\\eders\\doc.pdf')).toBe(true);
    expect(looksLikeLocalPath('"C:\\Users\\eders\\doc.pdf"')).toBe(true);
    expect(looksLikeLocalPath("/home/user/a.pdf")).toBe(true);
    expect(looksLikeLocalPath("not a path")).toBe(false);
  });
});
