/** Mini Atlas — barramento de mudanças: só mutações confirmadas, com coalescência e sem vazamento. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { DATA, dataChangeListenerCount, emitDataChange, isMutation, onDataChange, useDataChanged, withDataEvents } from "./dataEvents";

afterEach(() => vi.useRealTimers());

describe("withDataEvents", () => {
  it("anuncia a mutação só depois de o host confirmar; leituras e falhas não anunciam", async () => {
    const seen: string[] = [];
    const off = onDataChange((c) => seen.push(c.method));
    let release!: () => void;
    const svc = withDataEvents({
      listCourses: async () => [],
      createCourse: () => new Promise<void>((r) => (release = r)),
      deleteCourse: async () => {
        throw new Error("falhou");
      },
    });
    await svc.listCourses();
    const p = svc.createCourse();
    expect(seen).toEqual([]);
    release();
    await p;
    expect(seen).toEqual(["createCourse"]);
    await expect(svc.deleteCourse()).rejects.toThrow("falhou");
    expect(seen).toEqual(["createCourse"]);
    off();
  });

  it("classifica métodos do api", () => {
    for (const m of ["saveContentNotes", "updateContent", "createContent", "deleteUnit", "restoreTrashItem", "recordAttempt"]) expect(isMutation(m), m).toBe(true);
    for (const m of ["getContent", "listContents", "searchGlobal", "getDashboard", "exportJson"]) expect(isMutation(m), m).toBe(false);
  });

  it("filtros: texto de anotação não recarrega listas acadêmicas; título sim", () => {
    const academic = DATA.academic as (m: string) => boolean;
    expect(academic("saveContentNotes")).toBe(false);
    expect(academic("updateContent")).toBe(true);
    expect((DATA.contentMeta as (m: string) => boolean)("saveContentNotes")).toBe(false);
    expect((DATA.contentMeta as (m: string) => boolean)("updateContent")).toBe(true);
  });
});

describe("useDataChanged", () => {
  it("coalesce várias mutações em uma recarga e remove o listener ao desmontar", () => {
    vi.useFakeTimers();
    const before = dataChangeListenerCount();
    const cb = vi.fn();
    const { unmount } = renderHook(() => useDataChanged(/Course/, cb, 100));
    expect(dataChangeListenerCount()).toBe(before + 1);
    emitDataChange("createCourse");
    emitDataChange("updateCourse");
    emitDataChange("saveSettings");
    vi.advanceTimersByTime(100);
    expect(cb).toHaveBeenCalledTimes(1);
    unmount();
    expect(dataChangeListenerCount()).toBe(before);
    emitDataChange("createCourse");
    vi.advanceTimersByTime(200);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
