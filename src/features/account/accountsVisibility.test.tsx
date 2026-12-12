/**
 * 0.5.5 — o Atlas normal é compilado sem Supabase: nada de "Minha conta", chip de conta ou telas de
 * login. No Atlas Test (ou com Supabase embutido) a interface de contas continua disponível.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { LOCAL_ONLY_STATUS, type AccountStatus } from "./accountApi";

vi.mock("@/lib/channel", async (orig) => ({ ...(await orig<typeof import("@/lib/channel")>()), IS_TEST_CHANNEL: false }));

import { AccountProvider, accountsVisible } from "./AccountProvider";
import { AccountsOnly } from "./AccountsOnly";
import { SettingsLayout } from "@/features/settings/SettingsLayout";

const configured: AccountStatus = { ...LOCAL_ONLY_STATUS, configured: true };

function settings(status: AccountStatus, path = "/settings") {
  return render(
    <AccountProvider initial={status}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/settings" element={<SettingsLayout />}>
            <Route index element={<p>Preferências aqui</p>} />
            <Route
              path="account"
              element={
                <AccountsOnly fallback="/settings">
                  <p>Tela de conta</p>
                </AccountsOnly>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </AccountProvider>,
  );
}

describe("contas fora do Atlas normal 0.5.5", () => {
  it("regra: Test sempre; Stable só com Supabase configurado", () => {
    expect(accountsVisible(LOCAL_ONLY_STATUS, true)).toBe(true);
    expect(accountsVisible(LOCAL_ONLY_STATUS, false)).toBe(false);
    expect(accountsVisible(configured, false)).toBe(true);
  });

  it("Stable sem Supabase: sem aba Minha conta e a rota volta para Preferências", () => {
    settings(LOCAL_ONLY_STATUS, "/settings/account");
    expect(screen.queryByRole("link", { name: "Minha conta" })).toBeNull();
    expect(screen.queryByText("Tela de conta")).toBeNull();
    expect(screen.getByText("Preferências aqui")).toBeTruthy();
  });

  it("com Supabase configurado a aba e a tela continuam", () => {
    settings(configured, "/settings/account");
    expect(screen.getByRole("link", { name: "Minha conta" })).toBeTruthy();
    expect(screen.getByText("Tela de conta")).toBeTruthy();
  });
});
