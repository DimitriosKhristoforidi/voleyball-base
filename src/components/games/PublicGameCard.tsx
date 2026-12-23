import { Link } from "react-router-dom";
import { Badge } from "@/components/ui";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import type { PublicGameCard as Card } from "@/types/domain";

/** A game on the «Игры» tab: when, where, how many are going, what is on now. */
export function PublicGameCard({ game, past = false }: { game: Card; past?: boolean }) {
  const when = formatTimeOrTbd(game.start_time, game.end_time);
  const going =
    game.status === "cancelled"
      ? null
      : past
        ? game.going > 0
          ? `играли ${game.going}`
          : null
        : game.max_players != null
          ? `идут ${game.going} из ${game.max_players}`
          : `идут ${game.going}`;
  return (
    <Link
      to={`/games/${game.id}/view`}
      className="flex flex-col gap-1 rounded-2xl bg-surface-secondary px-4 py-3 transition-colors hover:bg-border/60"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] font-semibold">{formatDateHeadingRu(game.game_date)}</span>
        {going && <span className="shrink-0 text-sm text-muted">{going}</span>}
      </div>
      <div className="truncate text-[15px] text-muted">
        {[when, game.venue_name].filter(Boolean).join(" · ")}
      </div>
      {(game.status === "cancelled" || game.playing) && (
        <div className="mt-1">
          {game.status === "cancelled" ? (
            <Badge tone="danger">отменена</Badge>
          ) : (
            game.playing && (
              <Badge tone="success">
                идёт партия {game.playing.score_a ?? 0}:{game.playing.score_b ?? 0}
              </Badge>
            )
          )}
        </div>
      )}
    </Link>
  );
}
