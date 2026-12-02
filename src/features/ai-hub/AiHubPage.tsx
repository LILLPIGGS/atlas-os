import { useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_VERSION } from "@/lib/appVersion";
import { ChatPanel } from "./ChatPanel";
import { AiImportPanel } from "./AiImportPanel";

const TABS = [
  { id: "chat", label: "Assistentes" },
  { id: "import", label: "Importar materiais" },
] as const;

export function AiHubPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("chat");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          <Sparkles size={22} /> Central de IA
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          <strong>IATLAS</strong> ({APP_VERSION}) · GPT · Claude — acervo e busca processados localmente;
          APIs externas opcionais.
        </p>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              tab === t.id
                ? "bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]",
            )}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "chat" ? <ChatPanel /> : <AiImportPanel />}
    </div>
  );
}
