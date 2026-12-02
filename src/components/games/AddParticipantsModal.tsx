import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import {
  AppModal,
  Avatar,
  Button,
  SearchField,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import type { Player } from "@/types/domain";

interface AddParticipantsModalProps {
  isOpen: boolean;
  allActivePlayers: Player[];
  existingPlayerIds: Set<string>;
  onClose: () => void;
  onSubmit: (playerIds: string[]) => Promise<void>;
}

export function AddParticipantsModal({
  isOpen,
  allActivePlayers,
  existingPlayerIds,
  onClose,
  onSubmit,
}: AddParticipantsModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelected(new Set());
      setSearch("");
      setError(null);
    }
  }, [isOpen]);

  const candidates = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allActivePlayers.filter((p) => {
      if (existingPlayerIds.has(p.id)) return false;
      if (!term) return true;
      return (
        p.full_name.toLowerCase().includes(term) ||
        (p.telegram_username ?? "").toLowerCase().includes(term)
      );
    });
  }, [allActivePlayers, existingPlayerIds, search]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit() {
    if (selected.size === 0) return;
    setLoading(true);
    setError(null);
    try {
      await onSubmit(Array.from(selected));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка добавления");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      size="md"
      title="Добавить игроков"
      footer={
        <Button size="lg" loading={loading} disabled={selected.size === 0} onClick={() => void handleSubmit()}>
          {loading ? "Добавляем…" : selected.size > 0 ? `Добавить ${selected.size}` : "Выберите игроков"}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <SearchField value={search} onChange={setSearch} placeholder="Поиск игрока" />
        {candidates.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted">
            {existingPlayerIds.size > 0
              ? "Все подходящие игроки уже добавлены"
              : "Нет активных игроков"}
          </div>
        ) : (
          <ul className="-mx-1">
            {candidates.map((p) => {
              const on = selected.has(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-1 py-1.5 text-left hover:bg-surface-secondary/60"
                  >
                    <Avatar name={p.full_name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium">{p.full_name}</span>
                      {p.telegram_username && (
                        <span className="block truncate text-[13px] text-muted">
                          {formatTg(p.telegram_username)}
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors",
                        on ? "border-accent bg-accent text-accent-foreground" : "border-border text-transparent",
                      )}
                    >
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {error && <div className="text-sm text-danger">{error}</div>}
      </div>
    </AppModal>
  );
}

function formatTg(handle: string): string {
  return handle.startsWith("@") ? handle : `@${handle}`;
}
