import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { initials } from "@/lib/roster";
import { cn } from "@/lib/utils";
import { AppModal } from "@/components/ui/AppModal";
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
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={selected.size === 0 || loading}
          className="h-12 flex-1 rounded-2xl bg-accent text-base font-semibold text-accent-foreground disabled:opacity-40 md:flex-none md:px-6"
        >
          {loading ? "Добавляем…" : selected.size > 0 ? `Добавить ${selected.size}` : "Выберите игроков"}
        </button>
      }
    >
      <div className="flex flex-col gap-2">
        <label className="relative block">
          <span className="sr-only">Поиск игрока</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            placeholder="Поиск игрока"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 w-full rounded-full bg-surface-secondary pl-11 pr-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </label>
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
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-sm font-semibold text-foreground/80">
                      {initials(p.full_name)}
                    </span>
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
