import type { ParticipantWithPlayer } from "@/types/domain";
import type { RosterFilter, RosterRow as Row, rosterCounts } from "@/lib/roster";
import { cn } from "@/lib/utils";
import { RosterRow } from "./RosterRow";

interface RosterListProps {
  rows: Row[];
  filter: RosterFilter;
  onFilter: (f: RosterFilter) => void;
  counts: ReturnType<typeof rosterCounts>;
  pendingIds: Set<string>;
  rowErrors: Record<string, { message: string; retry: () => void }>;
  onToggleHere: (p: ParticipantWithPlayer) => void;
  onTogglePaid: (p: ParticipantWithPlayer, owed: number) => void;
  onOpen: (p: ParticipantWithPlayer) => void;
}

export function RosterList({
  rows,
  filter,
  onFilter,
  counts,
  pendingIds,
  rowErrors,
  onToggleHere,
  onTogglePaid,
  onOpen,
}: RosterListProps) {
  const pills: { id: RosterFilter; label: string }[] = [
    { id: "all", label: "Все" },
    { id: "unpaid", label: `Не оплатили · ${counts.unpaid}` },
    { id: "absent", label: `Нет в зале · ${counts.absent}` },
  ];
  return (
    <div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {pills.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onFilter(p.id)}
            aria-pressed={filter === p.id}
            className={cn(
              "h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors",
              filter === p.id
                ? "bg-accent text-accent-foreground"
                : "border border-border text-foreground/80 hover:bg-surface-secondary",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <div className="py-10 text-center text-sm text-muted">
          {filter === "unpaid" ? "Все оплатили" : "Все в зале"}
        </div>
      ) : (
        <ul>
          {rows.map((row) => {
            const p = row.participant;
            return (
              <RosterRow
                key={p.id}
                row={row}
                pending={pendingIds.has(p.id)}
                error={rowErrors[p.id]}
                onToggleHere={() => onToggleHere(p)}
                onTogglePaid={() => onTogglePaid(p, row.owed)}
                onOpen={() => onOpen(p)}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
