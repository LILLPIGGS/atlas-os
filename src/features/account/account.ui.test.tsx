/**
 * 0.6.0 — telas de conta com o host simulado (mock de `accountApi`). Cobre validação antes da
 * rede, mensagens específicas, envio duplicado, gravação de pendências antes de trocar de perfil
 * e reinício. NÃO é teste de integração com o Supabase (ver flow_tests.rs e TESTING.md).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { AccountStatus } from "./accountApi";

const api = vi.hoisted(() => ({
  status: vi.fn(),
  refresh: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  confirmEmail: vi.fn(),
  resendConfirmation: vi.fn(),
  requestPasswordReset: vi.fn(),
  verifyRecovery: vi.fn(),
  completePasswordReset: vi.fn(),
  finishWelcome: vi.fn(),
  localData: vi.fn(),
  deleteAccount: vi.fn(),
  updateName: vi.fn(),
  changePassword: vi.fn(),
  migrateLocal: vi.fn(),
}));
const switching = vi.hoisted(() => ({ restartAtlas: vi.fn(), savePendingBeforeSwitch: vi.fn() }));

vi.mock("./accountApi", async (orig) => ({ ...(await orig<typeof import("./accountApi")>()), accountApi: api }));
vi.mock("./profileSwitch", () => switching);
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ push: vi.fn() }) }));

import { AccountProvider, nextRefreshDelay } from "./AccountProvider";
import { AuthLayout } from "./AuthLayout";
import { ResetPasswordPage, SignInPage, SignUpPage, WelcomePage, ConfirmEmailPage } from "./AuthPages";
import { AccountSettingsPage } from "./AccountSettingsPage";
import { WelcomeGate } from "./WelcomeGate";
import { LOCAL_ONLY_STATUS } from "./accountApi";

const configured: AccountStatus = { ...LOCAL_ONLY_STATUS, configured: true, configSource: "file", welcomeDone: false, needsWelcome: true };
const signedIn: AccountStatus = {
  ...configured,
  mode: "account",
  needsWelcome: false,
  welcomeDone: true,
  session: "online",
  profileDir: "C:/dados/profiles/11111111-1111-4111-8111-111111111111",
  account: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "ana@exemplo.com",
    displayName: "Ana Souza",
    emailConfirmed: true,
    createdAt: "2026-12-01T00:00:00Z",
    lastSignInAt: null,
    lastVerifiedAt: "2026-12-09T00:00:00Z",
  },
};

function renderAt(path: string, status: AccountStatus = configured) {
  return render(
    <AccountProvider initial={status}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/conta" element={<AuthLayout />}>
            <Route path="boas-vindas" element={<WelcomePage />} />
            <Route path="entrar" element={<SignInPage />} />
            <Route path="criar" element={<SignUpPage />} />
            <Route path="confirmar" element={<ConfirmEmailPage />} />
            <Route path="redefinir" element={<ResetPasswordPage />} />
          </Route>
          <Route path="/settings/account" element={<AccountSettingsPage />} />
          <Route
            path="/"
            element={
              <WelcomeGate>
                <div>Painel do Atlas</div>
              </WelcomeGate>
            }
          />
        </Routes>
      </MemoryRouter>
    </AccountProvider>,
  );
}

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  switching.savePendingBeforeSwitch.mockResolvedValue(undefined);
  switching.restartAtlas.mockResolvedValue(undefined);
  api.status.mockResolvedValue(configured);
  api.refresh.mockResolvedValue(configured);
  api.localData.mockResolvedValue({ local: { exists: true, total: 0, counts: {}, libraryFiles: 0, sizeBytes: 0 }, localDir: "", accountTotal: null, migrations: [], canMigrate: false, reason: null, labels: [] });
});

describe("primeiro acesso", () => {
  it("leva às boas-vindas uma vez e permite continuar sem conta", async () => {
    api.localData.mockResolvedValue({ local: { exists: true, total: 42, counts: {}, libraryFiles: 0, sizeBytes: 0 }, localDir: "", accountTotal: null, migrations: [], canMigrate: false, reason: null, labels: [] });
    api.finishWelcome.mockResolvedValue(undefined);
    api.status.mockResolvedValue({ ...configured, needsWelcome: false, welcomeDone: true });
    renderAt("/");
    expect(await screen.findByText("Bem-vindo ao Atlas")).toBeTruthy();
    expect(await screen.findByText(/42 itens/)).toBeTruthy();
    // CUR-001: com estudos no modo local, "Continuar sem conta" é a primeira opção (em destaque).
    const options = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    const first = options.findIndex((t) => /Continuar sem conta|^Entrar|Criar conta/.test(t));
    expect(options[first]).toMatch(/Continuar sem conta/);
    fireEvent.click(screen.getByText("Continuar sem conta"));
    expect(await screen.findByText("Painel do Atlas")).toBeTruthy();
    expect(api.finishWelcome).toHaveBeenCalledTimes(1);
  });

  it("sem Supabase configurado não há boas-vindas e as telas de conta explicam o modo local", async () => {
    renderAt("/", LOCAL_ONLY_STATUS);
    expect(screen.getByText("Painel do Atlas")).toBeTruthy();
    renderAt("/conta/entrar", LOCAL_ONLY_STATUS);
    expect(screen.getByText("Contas indisponíveis")).toBeTruthy();
  });
});

describe("entrar", () => {
  it("valida antes de chamar o host", async () => {
    renderAt("/conta/entrar");
    fireEvent.click(screen.getByRole("button", { name: /^Entrar$/ }));
    expect(await screen.findByText(/e-mail válido/)).toBeTruthy();
    expect(screen.getByText("Informe a senha.")).toBeTruthy();
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it("credenciais erradas mostram a mensagem do host e não reiniciam", async () => {
    api.signIn.mockRejectedValue({ code: "invalid_credentials", message: "E-mail ou senha incorretos." });
    renderAt("/conta/entrar");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "errada123");
    fireEvent.click(screen.getByRole("button", { name: /^Entrar$/ }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeTruthy();
    expect(switching.restartAtlas).not.toHaveBeenCalled();
  });

  it("e-mail não confirmado oferece a confirmação", async () => {
    api.signIn.mockRejectedValue({ code: "email_not_confirmed", message: "Confirme o seu e-mail antes de entrar." });
    renderAt("/conta/entrar");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /^Entrar$/ }));
    expect(await screen.findByText("Confirmar e-mail")).toBeTruthy();
  });

  it("cliques repetidos enviam uma única solicitação; sucesso grava pendências e reinicia", async () => {
    let resolve!: (v: { restartRequired: boolean }) => void;
    api.signIn.mockReturnValue(new Promise((r) => (resolve = r)));
    renderAt("/conta/entrar");
    type("E-mail", " Ana@Exemplo.com ");
    type("Senha", "senhaforte1");
    const btn = screen.getByRole("button", { name: /^Entrar$/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    fireEvent.submit(btn.closest("form")!);
    await waitFor(() => expect(api.signIn).toHaveBeenCalledTimes(1));
    expect(api.signIn).toHaveBeenCalledWith({ email: "ana@exemplo.com", password: "senhaforte1" });
    expect(switching.savePendingBeforeSwitch).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ restartRequired: true }));
    await waitFor(() => expect(switching.restartAtlas).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Abrindo a sua conta…")).toBeTruthy();
  });

  it("se as anotações pendentes não gravarem, não entra na conta", async () => {
    switching.savePendingBeforeSwitch.mockRejectedValue(new Error("Não foi possível gravar uma anotação pendente (Cálculo)."));
    renderAt("/conta/entrar");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /^Entrar$/ }));
    expect(await screen.findByText(/anotação pendente/)).toBeTruthy();
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it("sem internet avisa que o login precisa de conexão", async () => {
    api.signIn.mockRejectedValue({ code: "network", message: "Sem conexão com o servidor de contas." });
    renderAt("/conta/entrar");
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(await screen.findByText(/precisam de conexão/)).toBeTruthy();
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /^Entrar$/ }));
    expect(await screen.findByText("Sem conexão com o servidor de contas.")).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
  });
});

describe("cadastro", () => {
  it("campos inválidos não chamam o host", async () => {
    renderAt("/conta/criar");
    fireEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
    expect(await screen.findByText("Informe o seu nome.")).toBeTruthy();
    expect(api.signUp).not.toHaveBeenCalled();
  });

  it("conta existente mostra caminhos para entrar ou recuperar", async () => {
    api.signUp.mockResolvedValue({ outcome: "already_exists", email: "ana@exemplo.com", restartRequired: false });
    renderAt("/conta/criar");
    type("Nome", "Ana");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    type("Confirmar senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
    expect(await screen.findByText(/Já existe uma conta/)).toBeTruthy();
    expect(screen.getByText("Recuperar senha")).toBeTruthy();
  });

  it("cadastro válido leva à confirmação do e-mail", async () => {
    api.signUp.mockResolvedValue({ outcome: "confirm_email", email: "ana@exemplo.com", restartRequired: false });
    renderAt("/conta/criar");
    type("Nome", "Ana");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    type("Confirmar senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
    expect(await screen.findByText("Confirme o seu e-mail")).toBeTruthy();
    expect(screen.getByText("ana@exemplo.com")).toBeTruthy();
  });
});

describe("redefinição de senha", () => {
  it("valida o link e depois a nova senha", async () => {
    api.verifyRecovery.mockResolvedValue("ana@exemplo.com");
    api.completePasswordReset.mockResolvedValue(undefined);
    renderAt("/conta/redefinir?email=ana@exemplo.com");
    fireEvent.change(screen.getByLabelText("Link do e-mail ou código"), { target: { value: "não é link" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/não parece um link/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Link do e-mail ou código"), {
      target: { value: "https://abcd.supabase.co/auth/v1/verify?token=x&type=recovery" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("heading", { name: "Nova senha" })).toBeTruthy();
    type(/^Nova senha$/, "curta");
    fireEvent.click(screen.getByRole("button", { name: /Salvar nova senha/ }));
    expect(await screen.findByText(/8 caracteres/)).toBeTruthy();
    type(/^Nova senha$/, "senhanova22");
    type("Confirmar nova senha", "senhanova22");
    fireEvent.click(screen.getByRole("button", { name: /Salvar nova senha/ }));
    expect(await screen.findByText("Senha redefinida")).toBeTruthy();
    expect(api.completePasswordReset).toHaveBeenCalledWith("senhanova22");
  });
});

describe("Minha conta", () => {
  it("mostra nome, e-mail, ID, estado e confirmação — sem indicador de sincronização", async () => {
    renderAt("/settings/account", signedIn);
    expect(screen.getAllByText("Ana Souza").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ana@exemplo.com").length).toBeGreaterThan(0);
    expect(screen.getByText(signedIn.account!.id)).toBeTruthy();
    expect(screen.getAllByText("Conectado").length).toBeGreaterThan(0);
    expect(screen.getByText("Sim")).toBeTruthy();
    expect(screen.queryByText(/sincronizado/i)).toBeNull();
  });

  it("sessão expirada mantém os dados e pede para entrar de novo", () => {
    renderAt("/settings/account", { ...signedIn, session: "expired" });
    expect(screen.getAllByText("Sessão expirada").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Entrar de novo/ })).toBeTruthy();
  });

  it("excluir exige a senha e a palavra EXCLUIR e explica o que é afetado", async () => {
    api.deleteAccount.mockResolvedValue({ restartRequired: true });
    renderAt("/settings/account", signedIn);
    fireEvent.click(screen.getByRole("button", { name: /Excluir conta…/ }));
    expect(screen.getByText(/Neste computador:/)).toBeTruthy();
    // ATL-065: apagar os dados deste PC vem marcado e explica o que acontece.
    const erase = screen.getByRole("checkbox", { name: /Apagar também os dados desta conta/ }) as HTMLInputElement;
    expect(erase.checked).toBe(true);
    expect(screen.getByText(/serão apagados no reinício/)).toBeTruthy();
    const submit = screen.getByRole("button", { name: /Excluir definitivamente/ });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    type("Senha atual", "senhaforte1");
    type(/Digite EXCLUIR/, "excluir");
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    type(/Digite EXCLUIR/, "EXCLUIR");
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(api.deleteAccount).toHaveBeenCalledWith({ password: "senhaforte1", confirmation: "EXCLUIR", eraseLocal: true }),
    );
    expect(switching.savePendingBeforeSwitch).toHaveBeenCalled();
  });

  it("ATL-065: desmarcar guarda os dados locais da conta excluída", async () => {
    api.deleteAccount.mockResolvedValue({ restartRequired: true });
    renderAt("/settings/account", signedIn);
    fireEvent.click(screen.getByRole("button", { name: /Excluir conta…/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Apagar também os dados desta conta/ }));
    expect(screen.getByText(/que o Atlas não abrirá mais/)).toBeTruthy();
    type("Senha atual", "senhaforte1");
    type(/Digite EXCLUIR/, "EXCLUIR");
    fireEvent.click(screen.getByRole("button", { name: /Excluir definitivamente/ }));
    await waitFor(() =>
      expect(api.deleteAccount).toHaveBeenCalledWith({ password: "senhaforte1", confirmation: "EXCLUIR", eraseLocal: false }),
    );
  });

  it("CDX-013: troca de conta pendente mostra o aviso para reiniciar", () => {
    renderAt("/settings/account", { ...signedIn, restartPending: true });
    expect(screen.getByText(/Outra conta foi conectada/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reiniciar agora" }));
    expect(switching.savePendingBeforeSwitch).toHaveBeenCalled();
  });

  it("modo local sem contas configuradas mostra o aviso e nenhum botão de login", () => {
    renderAt("/settings/account", LOCAL_ONLY_STATUS);
    expect(screen.getAllByText("Modo local").length).toBeGreaterThan(0);
    expect(screen.getByText(/ainda não estão configuradas/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Entrar$/ })).toBeNull();
  });
});

describe("renovação automática", () => {
  it("agenda 90 s antes de expirar, tenta de novo offline e para quando expira", () => {
    const now = 1_000_000;
    expect(nextRefreshDelay({ ...signedIn, expiresAt: now + 3600 }, now)).toBe((3600 - 90) * 1000 > 30 * 60_000 ? 30 * 60_000 : (3600 - 90) * 1000);
    expect(nextRefreshDelay({ ...signedIn, expiresAt: now + 100 }, now)).toBe(15_000);
    expect(nextRefreshDelay({ ...signedIn, session: "offline" }, now)).toBe(60_000);
    expect(nextRefreshDelay({ ...signedIn, session: "expired" }, now)).toBeNull();
    expect(nextRefreshDelay(LOCAL_ONLY_STATUS, now)).toBeNull();
  });
});

describe("pré-release 0.6.0 — avisos de dados locais", () => {
  it("CUR-011: aviso do registro de perfis aparece nas boas-vindas", async () => {
    renderAt("/conta/boas-vindas", { ...configured, registryWarning: "Registro de perfis danificado." });
    expect(await screen.findByText("Registro de perfis danificado.")).toBeTruthy();
  });

  it("CUR-003: o cadastro grava as anotações pendentes antes de criar a conta", async () => {
    const order: string[] = [];
    switching.savePendingBeforeSwitch.mockImplementation(async () => void order.push("save"));
    api.signUp.mockImplementation(async () => {
      order.push("signUp");
      return { outcome: "signed_in", email: "ana@exemplo.com", restartRequired: false };
    });
    renderAt("/conta/criar");
    type("Nome", "Ana");
    type("E-mail", "ana@exemplo.com");
    type("Senha", "senhaforte1");
    type("Confirmar senha", "senhaforte1");
    fireEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
    await waitFor(() => expect(order).toEqual(["save", "signUp"]));
  });
});

