/**
 * 0.6.0 — rascunhos de anotações isolados por perfil no localStorage (único por canal).
 * O modo local mantém a chave antiga: rascunhos de quem atualiza continuam recuperáveis.
 */
import { afterEach, describe, expect, it } from "vitest";
import { profileKey, setStorageProfile } from "./profileStorage";
import { localDraftStore } from "@/domain/noteSaveQueue";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

const draft = (contentId: string, text: string) => ({
  contentId,
  fields: { notesMd: text, summaryMd: null, formulasMd: null, examplesMd: null },
  editedAt: "2026-12-09T00:00:00Z",
});

afterEach(() => setStorageProfile(null));

describe("armazenamento por perfil", () => {
  it("modo local mantém as chaves de antes", () => {
    setStorageProfile(null);
    expect(profileKey("atlas.noteDraft.c1")).toBe("atlas.noteDraft.c1");
  });

  it("cada conta tem o próprio prefixo; ids inválidos não viram prefixo", () => {
    setStorageProfile(A);
    expect(profileKey("atlas.noteDraft.c1")).toBe(`atlas.p.${A}.noteDraft.c1`);
    setStorageProfile("../../x");
    expect(profileKey("atlas.noteDraft.c1")).toBe("atlas.noteDraft.c1");
  });

  it("rascunho de uma conta não aparece no modo local nem em outra conta", () => {
    const storage = memoryStorage();
    const store = localDraftStore(storage);
    setStorageProfile(null);
    store.write(draft("c1", "texto do modo local"));
    setStorageProfile(A);
    expect(store.read("c1")).toBeNull();
    store.write(draft("c1", "texto da conta A"));
    setStorageProfile(B);
    expect(store.read("c1")).toBeNull();
    setStorageProfile(A);
    expect(store.read("c1")?.fields.notesMd).toBe("texto da conta A");
    setStorageProfile(null);
    expect(store.read("c1")?.fields.notesMd).toBe("texto do modo local");
    expect(storage.keys().sort()).toEqual(["atlas.noteDraft.c1", `atlas.p.${A}.noteDraft.c1`]);
  });
});
