import { usePublicGame } from "@/queries/publicQueries";
import { PublicGameSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { Link, useParams } from "react-router-dom";
import { CalendarX, MapPin, Star } from "lucide-react";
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

  return (
    <PageShell>
      {game.title?.trim() && <p className="text-[15px] font-semibold text-muted">{game.title.trim()}</p>}

      <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight">
        {formatDateHeadingRu(game.game_date)}
      </h1>
      <p className="mt-1 text-lg text-muted">
        {formatTimeOrTbd(game.start_time, game.end_time)}
      </p>

      {game.status === "cancelled" && (
        <Banner tone="danger" className="mt-4 text-center text-[15px] font-semibold">
          Игра отменена
        </Banner>
      )}

      {game.rating_open && (
        <Button asChild className="mt-4">
          <Link to={`/games/${game.id}/rate`}>
            <Star />
            Оценить игру
          </Link>
        </Button>
      )}

      {game.venue && (
        <Card className="mt-5">
          <div className="text-[17px] font-semibold">{game.venue.name}</div>
          {game.venue.address && (
            <div className="mt-0.5 text-[15px] text-muted">{game.venue.address}</div>
          )}
          {game.venue.map_url && (
            <Button asChild className="mt-3">
              <a href={game.venue.map_url} target="_blank" rel="noreferrer noopener">
                <MapPin />
                Открыть на карте
              </a>
            </Button>
          )}
        </Card>
      )}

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

      <TeamsSection teams={game.teams} />
      <RoundsSection game={game} />
    </PageShell>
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
    <section className="mt-7">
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
  return (
    <section className="mt-7">
      <h2 className="mb-2 text-base font-semibold">Партии</h2>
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
