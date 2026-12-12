/**
 * Atlas 0.6.0 — telas de conta: boas-vindas, entrar, criar conta, confirmar e-mail, recuperar e
 * redefinir senha. Toda chamada passa pelo host; a interface valida antes, trava envios repetidos
 * e mostra mensagens de erro específicas.
 */
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, LogIn, MonitorSmartphone, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import {
  codeError,
  emailError,
  normalizeEmail,
  validateNewPassword,
  validateSignIn,
  validateSignUp,
  type FieldErrors,
} from "@/domain/accountValidation";
import { accountApi, type SwitchResult } from "./accountApi";
import { toAccountError, type AccountError } from "./accountErrors";
import { useAccount } from "./AccountProvider";
import { FormField, Notice, PasswordField, Spinner } from "./AccountUi";
import { AuthHeader, OfflineHint } from "./AuthLayout";
import { restartAtlas, savePendingBeforeSwitch } from "./profileSwitch";
import { useSubmit } from "./useSubmit";

function ErrorNotice({ error }: { error: AccountError | null }) {
  if (!error) return null;
  return (
    <Notice tone="error">
      {error.message}
      {error.code === "email_not_confirmed" && (
        <>
          {" "}
          <Link className="text-[var(--color-accent)] underline" to="/conta/confirmar">
            Confirmar e-mail
          </Link>
        </>
      )}
      {error.code === "user_already_exists" && (
        <>
          {" "}
          <Link className="text-[var(--color-accent)] underline" to="/conta/entrar">
            Entrar
          </Link>{" "}
          ·{" "}
          <Link className="text-[var(--color-accent)] underline" to="/conta/recuperar">
            Recuperar senha
          </Link>
        </>
      )}
    </Notice>
  );
}

/** Depois de entrar: reinicia para abrir o perfil da conta ou volta ao app. */
function useFinishSwitch() {
  const { reload } = useAccount();
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);
  const finish = async (r: SwitchResult) => {
    if (r.restartRequired) {
      setSwitching(true);
      await restartAtlas();
      return;
    }
    await reload();
    navigate("/", { replace: true });
  };
  return { switching, finish };
}

function SwitchingScreen() {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center" role="status" aria-live="polite">
      <Spinner size={22} className="text-[var(--color-accent)]" />
      <p className="text-sm font-medium">Abrindo a sua conta…</p>
      <p className="text-xs text-[var(--color-text-muted)]">O Atlas reinicia para carregar o espaço de dados da conta.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Boas-vindas (primeiro acesso)
// ---------------------------------------------------------------------------

export function WelcomePage() {
  const navigate = useNavigate();
  const { reload, status } = useAccount();
  const [localItems, setLocalItems] = useState<number | null>(null);
  const [error, setError] = useState<AccountError | null>(null);

  useEffect(() => {
    accountApi
      .localData()
      .then((d) => setLocalItems(d.local.total))
      .catch(() => setLocalItems(null));
  }, []);

  const { run: continueLocal, busy } = useSubmit(async () => {
    setError(null);
    try {
      await accountApi.finishWelcome();
      await reload();
      navigate("/", { replace: true });
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  const hasLocal = localItems != null && localItems > 0;
  const option = (icon: React.ReactNode, title: string, text: string, onClick: () => void, primary?: boolean) => (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-60",
        primary
          ? "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] hover:brightness-110"
          : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] hover:bg-[var(--color-bg-soft)]",
      )}
    >
      <span className="mt-0.5 text-[var(--color-accent)]">{icon}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-[var(--color-text-muted)]">{text}</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-5">
      <AuthHeader
        title="Bem-vindo ao Atlas"
        subtitle="Agora você pode ter uma conta. Ela é opcional: o Atlas continua completo sem ela."
      />
      {/* CUR-011: registro de perfis corrompido também é avisado aqui, não só em Minha conta. */}
      {status.registryWarning && <Notice tone="warning">{status.registryWarning}</Notice>}
      {hasLocal && (
        <Notice tone="success">
          Encontramos {localItems} {localItems === 1 ? "item" : "itens"} seus neste computador. Eles continuam no modo
          local, intactos. Uma conta nova começa vazia: depois de entrar, você decide se quer copiá-los para ela.
        </Notice>
      )}
      <div className="space-y-2.5">
        {/* CUR-001: com estudos no modo local, o caminho em destaque é continuar com eles. */}
        {hasLocal &&
          option(
            <MonitorSmartphone size={18} />,
            "Continuar sem conta",
            "Abrir os seus estudos deste computador, como antes. Dá para entrar depois em Configurações › Minha conta.",
            () => void continueLocal(),
            true,
          )}
        {option(<LogIn size={18} />, "Entrar", "Já tenho uma conta do Atlas.", () => navigate("/conta/entrar"), !hasLocal)}
        {option(<UserPlus size={18} />, "Criar conta", "Nome, e-mail e senha. Você confirma o e-mail depois.", () =>
          navigate("/conta/criar"),
        )}
        {!hasLocal &&
          option(
            <MonitorSmartphone size={18} />,
            "Continuar sem conta",
            "Usar o Atlas no modo local, como antes. Dá para entrar depois em Configurações › Minha conta.",
            () => void continueLocal(),
          )}
      </div>
      <ErrorNotice error={error} />
      <OfflineHint />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Entrar
// ---------------------------------------------------------------------------

export function SignInPage() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors<"email" | "password">>({});
  const [error, setError] = useState<AccountError | null>(null);
  const { status } = useAccount();
  const { switching, finish } = useFinishSwitch();

  const { run, busy } = useSubmit(async () => {
    setError(null);
    const v = validateSignIn({ email, password });
    setErrors(v);
    if (Object.keys(v).length) return;
    try {
      await savePendingBeforeSwitch();
      const r = await accountApi.signIn({ email: normalizeEmail(email), password });
      setPassword("");
      await finish(r);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  if (switching) return <SwitchingScreen />;
  const expired = status.mode === "account" && status.session === "expired";
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <AuthHeader
        title={expired ? "Entre de novo" : "Entrar"}
        subtitle={expired ? "Sua sessão expirou. Seus dados continuam neste computador." : "Use o e-mail e a senha da sua conta."}
        back={status.mode === "local" && !status.welcomeDone ? "/conta/boas-vindas" : "/settings/account"}
      />
      <OfflineHint />
      <FormField
        label="E-mail"
        type="email"
        autoComplete="email"
        autoFocus
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
        disabled={busy}
      />
      <PasswordField
        label="Senha"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        disabled={busy}
      />
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
        {busy ? <Spinner /> : <LogIn size={15} aria-hidden />} {busy ? "Entrando…" : "Entrar"}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <Link className="text-[var(--color-accent)] hover:underline" to={`/conta/recuperar${email ? `?email=${encodeURIComponent(normalizeEmail(email))}` : ""}`}>
          Esqueci a senha
        </Link>
        <Link className="text-[var(--color-accent)] hover:underline" to="/conta/criar">
          Criar conta
        </Link>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Criar conta
// ---------------------------------------------------------------------------

export function SignUpPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors<"name" | "email" | "password" | "confirm">>({});
  const [error, setError] = useState<AccountError | null>(null);
  const { switching, finish } = useFinishSwitch();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const { run, busy } = useSubmit(async () => {
    setError(null);
    const v = validateSignUp(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    try {
      // CUR-003: as anotações pendentes são gravadas ANTES do cadastro, como em "Entrar" — num
      // projeto sem confirmação de e-mail o cadastro já conecta a conta.
      await savePendingBeforeSwitch();
      const r = await accountApi.signUp({ name: form.name, email: normalizeEmail(form.email), password: form.password });
      if (r.outcome === "already_exists") {
        setError({ code: "user_already_exists", message: "Já existe uma conta com este e-mail. Entre ou recupere a senha." });
        return;
      }
      setForm((f) => ({ ...f, password: "", confirm: "" }));
      if (r.outcome === "confirm_email") {
        navigate(`/conta/confirmar?email=${encodeURIComponent(r.email)}&novo=1`, { replace: true });
        return;
      }
      await finish(r);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  if (switching) return <SwitchingScreen />;
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <AuthHeader title="Criar conta" subtitle="Você vai receber um e-mail para confirmar o endereço." back="/conta/boas-vindas" />
      <OfflineHint />
      <FormField label="Nome" autoComplete="name" autoFocus value={form.name} onChange={set("name")} error={errors.name} disabled={busy} maxLength={80} />
      <FormField label="E-mail" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} disabled={busy} />
      <PasswordField
        label="Senha"
        autoComplete="new-password"
        value={form.password}
        onChange={set("password")}
        error={errors.password}
        hint="Pelo menos 8 caracteres, com letras e números."
        showStrength
        disabled={busy}
      />
      <PasswordField label="Confirmar senha" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} error={errors.confirm} disabled={busy} />
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
        {busy ? <Spinner /> : <UserPlus size={15} aria-hidden />} {busy ? "Criando…" : "Criar conta"}
      </Button>
      <p className="text-center text-xs text-[var(--color-text-muted)]">
        Já tem conta?{" "}
        <Link className="text-[var(--color-accent)] hover:underline" to="/conta/entrar">
          Entrar
        </Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Confirmação de e-mail
// ---------------------------------------------------------------------------

/** Link do e-mail ou código numérico (quando o projeto usa SMTP próprio com código no modelo). */
function LinkOrCode({
  email,
  setEmail,
  value,
  setValue,
  busy,
  error,
}: {
  email: string;
  setEmail: (v: string) => void;
  value: string;
  setValue: (v: string) => void;
  busy: boolean;
  error?: string | null;
}) {
  const isCode = /^[\d\s-]{6,14}$/.test(value.trim());
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="verify-input">Link do e-mail ou código</Label>
        <Textarea
          id="verify-input"
          className="min-h-[76px] font-mono text-xs"
          placeholder="Cole aqui o link do e-mail (botão direito › Copiar endereço do link) ou digite o código"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
        />
        {error && (
          <p role="alert" className="text-[11px] text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </div>
      {isCode && <FormField label="E-mail da conta" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />}
    </div>
  );
}

function verifyPayload(value: string, email: string): { input: { link?: string; email?: string; code?: string }; error: string | null } {
  const v = value.trim();
  if (!v) return { input: {}, error: "Cole o link do e-mail ou digite o código." };
  if (/^[\d\s-]+$/.test(v)) {
    const ce = codeError(v) ?? emailError(email);
    return { input: { code: v, email: normalizeEmail(email) }, error: ce };
  }
  if (!/^https?:\/\//i.test(v)) return { input: {}, error: "Isso não parece um link. Copie o link inteiro do e-mail." };
  return { input: { link: v }, error: null };
}

export function ConfirmEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const fresh = params.get("novo") === "1";
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<AccountError | null>(null);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const { switching, finish } = useFinishSwitch();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const confirm = useSubmit(async () => {
    setError(null);
    const { input, error: fe } = verifyPayload(value, email);
    setFieldError(fe);
    if (fe) return;
    try {
      await savePendingBeforeSwitch();
      const r = await accountApi.confirmEmail(input);
      await finish(r);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  const resend = useSubmit(async () => {
    setError(null);
    const fe = emailError(email);
    if (fe) {
      setError({ code: "invalid_input", message: fe });
      return;
    }
    try {
      await accountApi.resendConfirmation(normalizeEmail(email));
      setSent(true);
      setCooldown(60);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  if (switching) return <SwitchingScreen />;
  return (
    <div className="space-y-4">
      <AuthHeader
        title="Confirme o seu e-mail"
        subtitle={
          email ? (
            <>
              Enviamos uma mensagem para <strong className="text-[var(--color-text)]">{email}</strong>.
            </>
          ) : (
            "Procure a mensagem de confirmação na sua caixa de entrada."
          )
        }
        back="/conta/entrar"
      />
      {fresh && (
        // CDX-002: a mesma mensagem para endereço novo e já cadastrado.
        <Notice tone="success">
          Se este e-mail ainda não tinha conta, ela foi criada e falta só confirmar. Se já tinha, nenhuma conta nova foi
          criada: entre ou use “Esqueci a senha”.
        </Notice>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-xs text-[var(--color-text-muted)]">
        <li>Abra o e-mail (confira também o spam).</li>
        <li>Clique no link de confirmação. A página que abrir no navegador pode mostrar um erro: tudo bem, a confirmação já foi feita.</li>
        <li>Volte aqui e entre com o e-mail e a senha.</li>
      </ol>
      <Button variant="primary" className="w-full" onClick={() => navigate(`/conta/entrar${email ? `?email=${encodeURIComponent(email)}` : ""}`)}>
        <LogIn size={15} aria-hidden /> Já confirmei — entrar
      </Button>

      <details className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-[var(--color-text-muted)]">Confirmar colando o link ou o código</summary>
        <form
          className="mt-3 space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void confirm.run();
          }}
        >
          <LinkOrCode email={email} setEmail={setEmail} value={value} setValue={setValue} busy={confirm.busy} error={fieldError} />
          <Button type="submit" variant="secondary" className="w-full" disabled={confirm.busy} aria-busy={confirm.busy}>
            {confirm.busy && <Spinner />} Confirmar e entrar
          </Button>
        </form>
      </details>

      <ErrorNotice error={error} />
      {sent && <Notice tone="success">Se o e-mail tiver uma conta pendente, uma nova mensagem foi enviada.</Notice>}
      <div className="flex items-center justify-between gap-2 text-xs">
        {!params.get("email") && (
          <input
            aria-label="E-mail para reenviar"
            className="h-8 min-w-0 flex-1 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-2 text-xs"
            placeholder="seu@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
        <Button variant="ghost" size="sm" onClick={() => void resend.run()} disabled={resend.busy || cooldown > 0}>
          {resend.busy && <Spinner size={12} />} {cooldown > 0 ? `Reenviar em ${cooldown}s` : "Reenviar e-mail"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recuperação de senha
// ---------------------------------------------------------------------------

export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<AccountError | null>(null);
  const [sent, setSent] = useState(false);

  const { run, busy } = useSubmit(async () => {
    setError(null);
    const fe = emailError(email);
    setFieldError(fe);
    if (fe) return;
    try {
      await accountApi.requestPasswordReset(normalizeEmail(email));
      setSent(true);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <AuthHeader title="Recuperar senha" subtitle="Enviaremos um link para redefinir a senha." back="/conta/entrar" />
      <OfflineHint />
      <FormField label="E-mail da conta" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError} disabled={busy || sent} />
      <ErrorNotice error={error} />
      {sent ? (
        <>
          <Notice tone="success">
            Se houver uma conta com este e-mail, a mensagem chega em alguns minutos. <strong>Não precisa clicar no link</strong>:
            copie-o (botão direito › Copiar endereço do link) e cole no próximo passo.
          </Notice>
          <Button type="button" variant="primary" className="w-full" onClick={() => navigate(`/conta/redefinir?email=${encodeURIComponent(normalizeEmail(email))}`)}>
            <KeyRound size={15} aria-hidden /> Já recebi o e-mail
          </Button>
        </>
      ) : (
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
          {busy && <Spinner />} {busy ? "Enviando…" : "Enviar link"}
        </Button>
      )}
    </form>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [value, setValue] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors<"password" | "confirm">>({});
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<AccountError | null>(null);
  const [done, setDone] = useState(false);

  const verify = useSubmit(async () => {
    setError(null);
    const { input, error: fe } = verifyPayload(value, email);
    setFieldError(fe);
    if (fe) return;
    try {
      setVerifiedEmail(await accountApi.verifyRecovery(input));
      setValue("");
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  const save = useSubmit(async () => {
    setError(null);
    const v = validateNewPassword(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    try {
      await accountApi.completePasswordReset(form.password);
      setForm({ password: "", confirm: "" });
      setDone(true);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  if (done) {
    return (
      <div className="space-y-4">
        <AuthHeader title="Senha redefinida" />
        <Notice tone="success">Pronto. Entre com a nova senha.</Notice>
        <Button variant="primary" className="w-full" onClick={() => navigate(`/conta/entrar?email=${encodeURIComponent(verifiedEmail ?? email)}`, { replace: true })}>
          <LogIn size={15} aria-hidden /> Entrar
        </Button>
      </div>
    );
  }

  if (!verifiedEmail) {
    return (
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void verify.run();
        }}
      >
        <AuthHeader title="Redefinir senha" subtitle="Cole o link que chegou no e-mail de recuperação." back={`/conta/recuperar${location.search}`} />
        <OfflineHint />
        <LinkOrCode email={email} setEmail={setEmail} value={value} setValue={setValue} busy={verify.busy} error={fieldError} />
        <p className="text-[11px] text-[var(--color-text-faint)]">
          Se você já clicou no link, copie o endereço que abriu no navegador e cole aqui. Cada link vale uma vez.
        </p>
        <ErrorNotice error={error} />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={verify.busy} aria-busy={verify.busy}>
          {verify.busy && <Spinner />} Continuar
        </Button>
      </form>
    );
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save.run();
      }}
    >
      <AuthHeader title="Nova senha" subtitle={<>Para a conta <strong className="text-[var(--color-text)]">{verifiedEmail}</strong>.</>} />
      <PasswordField
        label="Nova senha"
        autoComplete="new-password"
        autoFocus
        value={form.password}
        onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        error={errors.password}
        hint="Pelo menos 8 caracteres, com letras e números."
        showStrength
        disabled={save.busy}
      />
      <PasswordField
        label="Confirmar nova senha"
        autoComplete="new-password"
        value={form.confirm}
        onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
        error={errors.confirm}
        disabled={save.busy}
      />
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={save.busy} aria-busy={save.busy}>
        {save.busy && <Spinner />} Salvar nova senha
      </Button>
    </form>
  );
}
