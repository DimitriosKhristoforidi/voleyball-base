import { ChevronRight } from "lucide-react";
import { ListRow, SectionTitle } from "@/components/ui";
import { useDashboard } from "@/queries/listQueries";
import { formatDateHeadingRu } from "@/lib/date";
import { formatMoney } from "@/lib/roster";

/** «Долги» on the admin player card: the same debts as «Кто должен», this player only. */
export function PlayerDebts({ playerId }: { playerId: string }) {
  const { data } = useDashboard();
  const rows = data?.unpaid.filter((u) => u.player_id === playerId) ?? [];
  if (rows.length === 0) return null;
  return (
    <section data-testid="player-debts">
      <SectionTitle>Долги · {rows.length}</SectionTitle>
      <div>
        {rows.map((r) => {
          const amount = data?.debtAmounts[r.id];
          return (
            <ListRow
              key={r.id}
              to={`/games/${r.game_id}`}
              title={formatDateHeadingRu(r.game.game_date)}
              subtitle={r.game.venue?.name ?? "игра"}
              trailing={
                <span className="flex items-center gap-1">
                  {amount != null && amount > 0 ? (
                    <span className="text-sm font-semibold tabular-nums">{formatMoney(amount, "KGS")}</span>
                  ) : (
                    <span className="text-xs text-muted">сумма не задана</span>
                  )}
                  <ChevronRight className="size-5 text-muted" />
                </span>
              }
            />
          );
        })}
      </div>
    </section>
  );
}
