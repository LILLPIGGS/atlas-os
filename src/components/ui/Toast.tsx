import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type ToastItem = { id: string; message: string; tone: "success" | "error" | "info" };

const ToastCtx = createContext<{
  push: (message: string, tone?: ToastItem["tone"]) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((message: string, tone: ToastItem["tone"] = "success") => {
    const id = crypto.randomUUID();
    setItems((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm shadow-lg animate-fade-up",
              t.tone === "success" &&
                "border-[var(--color-success)]/30 bg-[var(--color-bg-elevated)] text-[var(--color-success)]",
              t.tone === "error" &&
                "border-[var(--color-danger)]/30 bg-[var(--color-bg-elevated)] text-[var(--color-danger)]",
              t.tone === "info" &&
                "border-[var(--color-border)] bg-[var(--color-bg-elevated)] text-[var(--color-text)]",
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast fora do provider");
  return ctx;
}
