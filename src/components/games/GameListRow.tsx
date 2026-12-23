import { ListRow } from "@/components/ui";
import { calculateParticipantPayments } from "@/lib/payments";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import { formatMoney, moneyState, rosterCounts } from "@/lib/roster";
import { cn } from "@/lib/utils";
import { playersCount } from "@/lib/plural";
import type { GameDetail } from "@/types/domain";

const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

/** One game in a list: date tile, time · venue, money or status on the right. */
export function GameListRow({ game }: { game: GameDetail }) {
  const [, m, d] = game.game_date.split("-").map(Number);
  const cancelled = game.status === "cancelled";
  const breakdown = calculateParticipantPayments(game);
  const counts = rosterCounts(game);
  const currency = game.venue?.currency ?? "KGS";

  let trailing;
  if (cancelled) {
    trailing = (
      <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger-soft-foreground">
        Отменена
      </span>
    );
  } else if (moneyState(breakdown) === "ok" && counts.billable > 0) {
    const done = (breakdown.remaining ?? 0) === 0;
    trailing = (
      <span className="flex flex-col items-end">
        <span className={cn("text-sm font-semibold tabular-nums", done ? "text-success" : "text-money-soft-foreground")}>
          {done ? "собрано" : `ждём ${formatMoney(breakdown.remaining ?? 0, currency)}`}
        </span>
        <span className="text-xs text-muted">{playersCount(counts.expected)}</span>
      </span>
    );
  } else {
    trailing = <span className="text-sm text-muted">{playersCount(counts.expected)}</span>;
  }

  return (
    <ListRow
      to={`/games/${game.id}`}
      muted={cancelled}
      leading={
        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-surface-secondary leading-none">
          <span className="text-lg font-bold">{d}</span>
          <span className="mt-0.5 text-[11px] text-muted">{MONTHS_SHORT[m - 1]}</span>
        </span>
      }
      title={formatDateHeadingRu(game.game_date)}
      subtitle={[formatTimeOrTbd(game.start_time, game.end_time), game.venue?.name, game.title]
        .filter(Boolean)
        .join(" · ")}
      trailing={trailing}
    />
  );
}
