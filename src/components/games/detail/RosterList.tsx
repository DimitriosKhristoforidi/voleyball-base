import type { ParticipantWithPlayer } from "@/types/domain";
import type { RosterFilter, RosterRow as Row, rosterCounts } from "@/lib/roster";
import { Pill } from "@/components/ui";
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
    ...(counts.reserve > 0 ? [{ id: "reserve" as const, label: `Резерв · ${counts.reserve}` }] : []),
  ];
  return (
    <div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {pills.map((p) => (
          <Pill key={p.id} variant="filter" size="sm" active={filter === p.id} onClick={() => onFilter(p.id)}>
            {p.label}
          </Pill>
        ))}
      </div>
      {rows.length === 0 ? (
        <div className="py-10 text-center text-sm text-muted">
          {filter === "unpaid" ? "Все оплатили" : filter === "reserve" ? "Резерв пуст" : "Все в зале"}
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
