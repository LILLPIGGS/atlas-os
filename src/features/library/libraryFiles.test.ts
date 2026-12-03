import { describe, expect, it } from "vitest";
import { looksLikeHttpUrl, looksLikeLocalPath } from "./libraryFiles";
import { api } from "@/services/api";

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

it("a busca documental não devolve um PDF enviado à Lixeira no navegador", async () => {
  localStorage.clear();
  try {
    const item = (await api.createLibraryItem({ title: "PDF sintético", kind: "pdf", path: "idb://sintetico" })) as { id: string };
    await api.replaceDocumentSegments({
      libraryItemId: item.id,
      segments: [{ pageNumber: 1, content: "eletromagnetismo sintético" }],
    });
    expect(await api.searchDocumentSegments({ query: "eletromagnetismo" })).toHaveLength(1);
    await api.deleteLibraryItem(item.id);
    expect(await api.searchDocumentSegments({ query: "eletromagnetismo" })).toEqual([]);
  } finally {
    localStorage.clear();
  }
});
