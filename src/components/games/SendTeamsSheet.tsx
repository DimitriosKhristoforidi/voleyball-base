import { Check, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { AppModal, Pill } from "@/components/ui";
import { cn } from "@/lib/utils";
import { colorOf } from "./teamColor";
import type { GameTeamWithMembers } from "@/types/domain";

interface SendTeamsSheetProps {
  isOpen: boolean;
  teams: GameTeamWithMembers[];
  /** Teams already in a round: not pre-checked. */
  playedTeamIds: ReadonlySet<string>;
  /** Players marked «пришёл»: only they are counted and sent. */
  attendedIds: ReadonlySet<string>;
  onClose: () => void;
  onNext: (teamIds: string[]) => void;
}

/** Pick which teams go to the group chat. */
export function SendTeamsSheet({ isOpen, teams, playedTeamIds, attendedIds, onClose, onNext }: SendTeamsSheetProps) {
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    const fresh = teams.filter((t) => !playedTeamIds.has(t.id) && t.members.length > 0);
    setPicked(new Set((fresh.length > 0 ? fresh : teams).map((t) => t.id)));
    // Pre-check once per opening, not on every cache update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const ids = teams.filter((t) => picked.has(t.id)).map((t) => t.id);

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title="Составы в чат"
      size="sm"
      footer={
        <Pill variant="primary" disabled={ids.length === 0} onClick={() => onNext(ids)}>
          <Send />
          Дальше
        </Pill>
      }
    >
      <div className="flex flex-col gap-1.5">
        {teams.map((t) => {
          const on = picked.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(t.id)}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors",
                on ? "bg-accent-soft text-accent-soft-foreground" : "bg-surface-secondary",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px]",
                  on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-background",
                )}
              >
                {on && <Check className="size-4" />}
              </span>
              <span className={cn("size-2.5 shrink-0 rounded-full", colorOf(t.color).dot)} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="text-xs text-muted">
                {t.members.filter((id) => attendedIds.has(id)).length}
                {playedTeamIds.has(t.id) ? " · играла" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </AppModal>
  );
}
