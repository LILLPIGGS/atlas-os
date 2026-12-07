import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import "./styles/index.css";
import { isTauri } from "@/lib/utils";
import { installCloseGuard } from "@/lib/closeGuard";

// ATL-050: ao fechar a janela, grava as anotações pendentes (ou pergunta, se não conseguir).
if (isTauri()) {
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => installCloseGuard(getCurrentWindow()))
    .catch((e) => console.error("Não foi possível instalar a proteção de fechamento", e));
}

// 0.5.3: só o Atlas Test carrega telemetria e feature flags. A comparação usa a constante
// injetada pelo Vite para que a build Stable elimine este import (scripts/check-stable-bundle.mjs).
if (__ATLAS_CHANNEL__ === "test") {
  void import("@/features/devcenter/boot")
    .then(({ bootTestChannel }) => bootTestChannel())
    .catch((e) => console.error("Falha ao iniciar a telemetria do Atlas Test", e));
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);