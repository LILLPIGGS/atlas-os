import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { TrashItem } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";
import { HelpTip } from "@/features/help/HelpTip";

const TYPE_LABELS: Record<string, string> = {
  content: "Conteúdo",
  exercise: "Exercício",
  unit: "Unidade",
  study_plan: "Plano de estudos",
  library: "Material da biblioteca",
};

export function TrashPage() {
  const toast = useToast();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setItems(await api.listTrash());
    } catch (e) {
      toast.push(errorMessage(e, "Falha ao carregar lixeira"), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          Lixeira <HelpTip tutorialId="trash" />
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Itens excluídos podem ser restaurados ou removidos permanentemente.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-[var(--color-text-muted)]">Carregando…</p>
      ) : !items.length ? (
        <EmptyState
          icon={<Trash2 size={20} />}
          title="Lixeira vazia"
          description="Quando você excluir conteúdos, exercícios, unidades ou planos, eles aparecem aqui."
        />
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={`${item.entityType}:${item.entityId}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
            >
              <div>
                <div className="font-medium">{item.title}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
                  <Badge>{TYPE_LABELS[item.entityType] ?? item.entityType}</Badge>
                  <span>Excluído em {formatDate(item.deletedAt)}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      await api.restoreTrashItem(item.entityType, item.entityId);
                      toast.push("Item restaurado");
                    } catch (e) {
                      toast.push(`Não foi possível restaurar: ${errorMessage(e)}`, "error");
                    }
                    await load();
                  }}
                >
                  <RotateCcw size={14} /> Restaurar
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    if (
                      !confirm(
                        `Excluir permanentemente "${item.title}"? Esta ação não pode ser desfeita.`,
                      )
                    ) {
                      return;
                    }
                    try {
                      await api.purgeTrashItem(item.entityType, item.entityId);
                      toast.push("Item excluído permanentemente");
                    } catch (e) {
                      toast.push(`Não foi possível excluir: ${errorMessage(e)}`, "error");
                    }
                    await load();
                  }}
                >
                  <Trash2 size={14} /> Excluir
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
