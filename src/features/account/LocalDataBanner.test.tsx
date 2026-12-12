/** CUR-001 — conta vazia com dados no modo local: o Painel avisa e oferece a cópia. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LOCAL_ONLY_STATUS, type AccountStatus } from "./accountApi";

const api = vi.hoisted(() => ({ localData: vi.fn(), status: vi.fn(), refresh: vi.fn() }));
vi.mock("./accountApi", async (orig) => ({ ...(await orig<typeof import("./accountApi")>()), accountApi: api }));

import { AccountProvider } from "./AccountProvider";
import { LocalDataBanner } from "./LocalDataBanner";

const signedIn: AccountStatus = {
  ...LOCAL_ONLY_STATUS,
  configured: true,
  mode: "account",
  session: "online",
  account: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "bia@exemplo.com",
    displayName: "Bia",
    emailConfirmed: true,
    createdAt: null,
    lastSignInAt: null,
    lastVerifiedAt: null,
  },
};
const info = (total: number, canMigrate: boolean) => ({
  local: { exists: true, total, counts: {}, libraryFiles: 0, sizeBytes: 0 },
  localDir: "",
  accountTotal: 0,
  migrations: [],
  canMigrate,
  reason: null,
  labels: [],
});

function show(status: AccountStatus) {
  return render(
    <AccountProvider initial={status}>
      <MemoryRouter>
        <LocalDataBanner />
      </MemoryRouter>
    </AccountProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.refresh.mockResolvedValue(signedIn);
});

describe("LocalDataBanner", () => {
  it("avisa numa conta vazia quando o modo local tem estudos e some ao dispensar", async () => {
    api.localData.mockResolvedValue(info(42, true));
    show(signedIn);
    expect(await screen.findByText(/42 itens do modo local/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByText(/itens do modo local/)).toBeNull();
  });

  it("não aparece no modo local nem quando a cópia não é possível", async () => {
    api.localData.mockResolvedValue(info(42, false));
    const { unmount } = show(signedIn);
    await Promise.resolve();
    expect(screen.queryByText(/itens do modo local/)).toBeNull();
    unmount();
    show(LOCAL_ONLY_STATUS);
    expect(api.localData).toHaveBeenCalledTimes(1);
  });
});
