import { formatMoney, moneyState, type rosterCounts } from "@/lib/roster";
import type { CostBreakdown } from "@/lib/payments";
import type { GameDetail } from "@/types/domain";

interface MoneyCardProps {
  game: GameDetail;
  breakdown: CostBreakdown;
  counts: ReturnType<typeof rosterCounts>;
  share: number | null;
  onSetCost: () => void;
}

export function MoneyCard({ game, breakdown, counts, share, onSetCost }: MoneyCardProps) {
  const currency = game.venue?.currency ?? "KGS";
  const total = breakdown.total_cost;
  const limit = game.max_players != null ? ` · лимит ${game.max_players}` : "";

  const state = moneyState(breakdown);
  if (state !== "ok" || total == null) {
    return (
      <div className="rounded-[20px] bg-surface-secondary p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[17px] font-semibold">
              {state === "no_time" ? "Не задано время окончания" : "Стоимость не задана"}
            </div>
            <div className="mt-0.5 text-sm text-muted">
              {state === "no_time"
                ? "Укажите время окончания, чтобы посчитать доли"
                : `Пришли ${counts.here}/${counts.expected}${limit}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onSetCost}
            className="h-11 shrink-0 rounded-full bg-accent px-5 text-sm font-semibold text-accent-foreground"
          >
            Указать
          </button>
        </div>
      </div>
    );
  }

  const remaining = breakdown.remaining ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((breakdown.collected / total) * 100)) : 0;

  return (
    <div className="rounded-[20px] bg-money-soft p-4 text-money-soft-foreground">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        {remaining > 0 ? (
          <>
            <div className="text-2xl font-bold tabular-nums">
              {formatMoney(remaining, currency)}
            </div>
            <div className="text-sm">осталось собрать</div>
          </>
        ) : (
          <div className="text-2xl font-bold">Всё собрано</div>
        )}
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-money-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Собрано"
      >
        <div className="h-full rounded-full bg-money" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>
          Пришли {counts.here}/{counts.expected}
          {limit}
        </span>
        <span>
          Оплатили {counts.paid}/{counts.billable}
        </span>
        {share != null && <span>по {formatMoney(share, currency)}</span>}
      </div>
      <div className="mt-1 text-[13px] opacity-80">
        Собрано {formatMoney(breakdown.collected, currency)} из{" "}
        {formatMoney(total, currency)}
        {game.cost_source === "venue_auto" && " · авто из цены площадки"}
      </div>
    </div>
  );
}
