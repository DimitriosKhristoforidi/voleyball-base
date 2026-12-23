import { roundWinsLine } from "@/lib/roundWins";
import { gameHasStarted } from "@/lib/ratingWindow";
import { usePublicGame } from "@/queries/publicQueries";
import { PublicGameSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { Link, useParams } from "react-router-dom";
import { CalendarX, ChevronRight, MapPin, Star } from "lucide-react";
import { Badge, Banner, Button, Card, EmptyState } from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { colorOf } from "@/components/games/teamColor";
import { cn } from "@/lib/utils";

import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import type { PublicGameView } from "@/types/domain";

export default function PublicGamePage() {
  const { id } = useParams<{ id: string }>();
  const gameQuery = usePublicGame(id ?? "");
  const game: PublicGameView | null = gameQuery.data ?? null;
  const loading = id ? gameQuery.isPending : false;
  const error = !id
    ? "Ссылка недействительна"
    : game
      ? null
      : gameQuery.error
        ? gameQuery.error instanceof Error
          ? gameQuery.error.message
          : "Ошибка загрузки"
        : gameQuery.isSuccess
          ? "Игра не найдена"
          : null;

  if (loading) {
    return (
      <PageShell>
        <PublicGameSkeleton />
      </PageShell>
    );
  }

  if (error || !game) {
    return (
      <PageShell>
        <EmptyState
          icon={CalendarX}
          title={error ?? "Игра не найдена"}
          description="Её могли удалить. Посмотрите список игр."
          action={
            <Button asChild variant="secondary">
              <Link to="/g">Все игры</Link>
            </Button>
          }
        />
      </PageShell>
    );
  }

  // Rounds and teams make the right column; without them the lineup stays one column.
  const hasSide = game.rounds.length > 0 || game.teams.length > 0;

  return (
    <PageShell>
      <div data-row="head" className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {game.title?.trim() && <p className="text-[15px] font-semibold text-muted">{game.title.trim()}</p>}
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight md:text-[32px]">
            {formatDateHeadingRu(game.game_date)}
          </h1>
          <p className="mt-0.5 text-lg text-muted">{formatTimeOrTbd(game.start_time, game.end_time)}</p>
        </div>
        {game.rating_open && gameHasStarted(game) && (
          <Button asChild className="mt-1 shrink-0">
            <Link to={`/games/${game.id}/rate`} aria-label="Оценить игру">
              <Star />
              Оценить<span className="hidden sm:inline"> игру</span>
            </Link>
          </Button>
        )}
      </div>

      {game.status === "cancelled" && (
        <Banner tone="danger" className="mt-4 text-center text-[15px] font-semibold">
          Игра отменена
        </Banner>
      )}

      {game.venue && <VenueLine venue={game.venue} />}

      <div
        data-layout={hasSide ? "columns" : "single"}
        className={cn("md:mt-2", hasSide ? "md:grid md:grid-cols-2 md:gap-x-10" : "md:max-w-xl")}
      >
        <RoundsSection game={game} />
        <section className="md:col-start-1 md:row-span-2 md:row-start-1">
          <div className="mt-7 flex items-baseline justify-between">
            <h2 className="text-base font-semibold">Состав</h2>
            <span className="text-sm text-muted">
              {game.players.length}
              {game.max_players != null && ` из ${game.max_players}`}
            </span>
          </div>
          {game.players.length === 0 ? (
            <p className="py-4 text-[15px] text-muted">Пока никого нет</p>
          ) : (
            <PlayerList players={game.players} />
          )}

          {game.reserve.length > 0 && (
            <>
              <div className="mt-7 flex items-baseline justify-between">
                <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Резерв</h3>
                <span className="text-sm text-muted">{game.reserve.length}</span>
              </div>
              <p className="mt-1 text-sm text-muted">
                Если кто-то откажется, первый из резерва пойдёт вместо него.
              </p>
              <PlayerList players={game.reserve} muted />
            </>
          )}
        </section>
        <TeamsSection teams={game.teams} />
      </div>
    </PageShell>
  );
}

/** The venue in one line; with a map link the whole line opens the map. */
function VenueLine({ venue }: { venue: NonNullable<PublicGameView["venue"]> }) {
  const body = (
    <>
      <MapPin className="size-[18px] shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold">{venue.name}</span>
        {venue.address && <span className="text-muted"> · {venue.address}</span>}
      </span>
      {venue.map_url && (
        <span className="flex shrink-0 items-center text-sm text-muted">
          Карта
          <ChevronRight className="size-4" />
        </span>
      )}
    </>
  );
  const cls = "mt-4 flex min-h-12 items-center gap-2.5 rounded-2xl bg-surface-secondary px-4 py-2.5 text-[15px] md:max-w-xl";
  return venue.map_url ? (
    <a href={venue.map_url} target="_blank" rel="noreferrer noopener" className={cn(cls, "transition-[scale] active:scale-[0.99]")}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function PlayerList({
  players,
  muted = false,
}: {
  players: { full_name: string; telegram_username: string | null }[];
  muted?: boolean;
}) {
  return (
    <ol className="mt-1">
      {players.map((p, i) => (
        <li
          key={`${p.full_name}-${i}`}
          className="flex min-h-12 items-center gap-3 border-b border-border/70 py-1.5 last:border-b-0"
        >
          <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted">{i + 1}</span>
          <span
            className={`min-w-0 flex-1 truncate text-base font-medium${muted ? " text-muted" : ""}`}
          >
            {p.full_name}
          </span>
          {p.telegram_username && (
            <span className="shrink-0 text-sm text-muted">{formatTelegram(p.telegram_username)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}

/** Every team of the evening (only players marked «пришёл»). */
function TeamsSection({ teams }: { teams: PublicGameView["teams"] }) {
  if (teams.length === 0) return null;
  return (
    <section className="mt-7 md:col-start-2">
      <h2 className="mb-2 text-base font-semibold">Команды</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {teams.map((t) => (
          <div key={t.id} className="rounded-[20px] bg-surface-secondary p-3">
            <p className="mb-2 flex items-center gap-2 font-semibold">
              <span className={cn("size-3 rounded-full", colorOf(t.color).dot)} />
              {t.name}
              <span className="text-xs font-normal text-muted">{t.players.length}</span>
            </p>
            <ul className="flex flex-col gap-1 text-[15px]">
              {t.players.map((p, i) => (
                <li key={`${p.full_name}-${i}`} className="truncate rounded-xl bg-background px-3 py-1.5">
                  {p.full_name}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The playing round with its live score on top, then played ones, newest first. */
function RoundsSection({ game }: { game: PublicGameView }) {
  if (game.rounds.length === 0) return null;
  const name = (id: string) => game.teams.find((t) => t.id === id)?.name ?? "Команда";
  const playing = game.rounds.find((r) => r.status === "playing");
  const finished = game.rounds.filter((r) => r.status === "finished");
  const wins = roundWinsLine(game.rounds, name);
  return (
    <section className="mt-7 md:col-start-2 md:row-start-1">
      <h2 className="mb-2 text-base font-semibold">Партии</h2>
      {wins && <p className="-mt-1 mb-2 text-sm text-muted">Победы: {wins}</p>}
      {playing && (
        <Card className="mb-2 flex flex-col items-center gap-1 text-center">
          <Badge tone="success">идёт</Badge>
          <div className="text-[40px] font-bold leading-tight tabular-nums">
            {playing.score_a ?? 0} : {playing.score_b ?? 0}
          </div>
          <div className="text-[15px] text-muted">
            {name(playing.team_a_id)} — {name(playing.team_b_id)}
          </div>
        </Card>
      )}
      <div className="flex flex-col gap-1.5">
        {[...finished].reverse().map((r, i) => {
          const aWon = (r.score_a ?? 0) > (r.score_b ?? 0);
          return (
            <div key={r.id} className="flex items-center gap-2 rounded-2xl bg-surface-secondary px-4 py-3 text-[15px]">
              <span className="text-muted">{finished.length - i}</span>
              <span className={cn("min-w-0 truncate", aWon && "font-semibold")}>{name(r.team_a_id)}</span>
              <span className="shrink-0 tabular-nums">
                {r.score_a} : {r.score_b}
              </span>
              <span className={cn("min-w-0 truncate", !aWon && "font-semibold")}>{name(r.team_b_id)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function formatTelegram(username: string): string {
  const h = username.trim();
  return h.startsWith("@") ? h : `@${h}`;
}
