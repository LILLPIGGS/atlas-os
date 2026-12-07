import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * Isola falhas de React para não derrubar a sessão inteira do WebView.
 * Dados locais (SQLite) não são tocados.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Atlas ErrorBoundary]", error, info.componentStack);
    if (__ATLAS_CHANNEL__ === "test") {
      void import("@/features/devcenter/telemetry")
        .then(({ reportUiCrash }) => reportUiCrash(error, info.componentStack))
        .catch(() => undefined);
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--color-bg)] p-8 text-center">
          <h1 className="text-lg font-semibold text-[var(--color-text)]">
            Algo falhou na interface
          </h1>
          <p className="max-w-md text-sm text-[var(--color-text-muted)]">
            O Atlas isolou o erro para não fechar o aplicativo. Seus dados acadêmicos,
            conversas e PDFs não foram apagados.
          </p>
          <pre className="max-h-32 max-w-lg overflow-auto rounded-lg bg-[var(--color-bg-soft)] p-3 text-left text-xs text-[var(--color-danger)]">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm text-white"
            onClick={() => {
              this.setState({ error: null });
              window.location.hash = "#/";
              window.location.reload();
            }}
          >
            Recarregar a interface
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
