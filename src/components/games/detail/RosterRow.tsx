import { Banknote, Check, RotateCcw } from "lucide-react";
import { Avatar, TapToggle } from "@/components/ui";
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

export function RosterRow({ row, pending, error, onToggleHere, onTogglePaid, onOpen }: RosterRowProps) {
  const name = row.participant.player.full_name;
  return (
    <li
      className={cn(
        "border-b border-border/70 transition-opacity duration-200 last:border-b-0",
        row.isCancelled && "opacity-55",
      )}
    >
      <div className="flex items-center gap-3 py-2">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
          aria-label={`${name}: подробнее`}
        >
          <Avatar name={name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-medium">{name}</span>
            <span className="block truncate text-[13px] text-muted">{row.caption}</span>
          </span>
        </button>
        {!row.isCancelled && (
          <TapToggle
            label={`${name}: пришёл`}
            pressed={row.isHere}
            tone="accent"
            disabled={pending}
            onToggle={onToggleHere}
          >
            <Check strokeWidth={2.6} />
          </TapToggle>
        )}
        <TapToggle
          label={`${name}: оплатил`}
          pressed={row.isPaid}
          tone="money"
          disabled={pending}
          onToggle={onTogglePaid}
        >
          <Banknote />
        </TapToggle>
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
