import { Banknote, Check, RotateCcw } from "lucide-react";
import type { RosterRow as Row } from "@/lib/roster";
import { cn } from "@/lib/utils";

interface RosterRowProps {
  row: Row;
  pending: boolean;
  error?: { message: string; retry: () => void };
  onToggleHere: () => void;
  onTogglePaid: () => void;
  onOpen: () => void;
}

const round =
  "flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors disabled:opacity-50";
const off = "border-border bg-background text-muted/60 hover:text-foreground";

export function RosterRow({
  row,
  pending,
  error,
  onToggleHere,
  onTogglePaid,
  onOpen,
}: RosterRowProps) {
  const name = row.participant.player.full_name;
  return (
    <li className={cn("border-b border-border/70 last:border-b-0", row.isCancelled && "opacity-55")}>
      <div className="flex items-center gap-3 py-2">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
          aria-label={`${name}: подробнее`}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-sm font-semibold text-foreground/80">
            {row.initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-medium">{name}</span>
            <span className="block truncate text-[13px] text-muted">{row.caption}</span>
          </span>
        </button>
        {!row.isCancelled && (
          <button
            type="button"
            onClick={onToggleHere}
            disabled={pending}
            aria-pressed={row.isHere}
            aria-label={`${name}: пришёл`}
            title="Пришёл"
            className={cn(
              round,
              row.isHere ? "border-accent bg-accent text-accent-foreground" : off,
            )}
          >
            <Check className="size-5" strokeWidth={2.6} />
          </button>
        )}
        <button
          type="button"
          onClick={onTogglePaid}
          disabled={pending}
          aria-pressed={row.isPaid}
          aria-label={`${name}: оплатил`}
          title="Оплатил"
          className={cn(
            round,
            row.isPaid ? "border-money bg-money text-money-foreground" : off,
          )}
        >
          <Banknote className="size-5" />
        </button>
      </div>
      {error && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-danger-soft px-3 py-1.5 text-[13px] text-danger-soft-foreground">
          <span className="truncate">{error.message}</span>
          <button
            type="button"
            onClick={error.retry}
            className="flex h-8 shrink-0 items-center gap-1 rounded-full px-2 font-medium"
          >
            <RotateCcw className="size-3.5" />
            Повторить
          </button>
        </div>
      )}
    </li>
  );
}
