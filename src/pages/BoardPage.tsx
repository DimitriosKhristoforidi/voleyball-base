import { Clock, Play } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AppModal, Button, EmptyState, Pill } from "@/components/ui";
import { Scoreboard } from "@/components/board/Scoreboard";
import { BoardSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { colorOf } from "@/components/games/teamColor";
import { BoardClosedError, boardService } from "@/services/boardService";
import { useBoard } from "@/queries/boardQueries";
import { qk } from "@/queries/keys";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import type { BoardApi } from "@/lib/scoreboard";
import { cn } from "@/lib/utils";
import type { BoardView } from "@/types/domain";

type PlayingRound = BoardView["rounds"][number];

// Halves stack top/bottom in portrait, so no «left/right» names.
const FREE_LEFT = { id: "left", name: "Команда 1", color: "blue" };
const FREE_RIGHT = { id: "right", name: "Команда 2", color: "amber" };

/** /board — a free scoreboard; /board/:token — the evening of one game, for anyone with the link. */
export default function BoardPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  if (!token) {
    // Opened straight from a link: there is nothing to go back to, so open
    // the players' app (a guest would land on sign-in from the admin home).
    const close = () => (location.key === "default" ? navigate("/g") : navigate(-1));
    return <Scoreboard teamA={FREE_LEFT} teamB={FREE_RIGHT} onClose={close} />;
  }
  return <EveningBoard token={token} />;
}

function EveningBoard({ token }: { token: string }) {
  const client = useQueryClient();
  const [board, setBoard] = useState<PlayingRound | null>(null);
  const query = useBoard(token, { live: board == null });
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const api: BoardApi = useMemo(
    () => ({
      setScore: (id, a, b) => boardService.setScore(token, id, a, b),
      finish: (id, a, b) => boardService.finish(token, id, a, b),
      cancel: (id) => boardService.cancel(token, id),
    }),
    [token],
  );

  if (query.isPending) return <BoardSkeleton />;
  if (query.error instanceof BoardClosedError) {
    return (
      <div className="min-h-full bg-background px-4 pt-16">
        <EmptyState
          icon={Clock}
          title="Табло этой игры уже закрыто"
          description="Ссылка работает в день игры до 06:00 следующего дня."
        />
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <div className="min-h-full bg-background px-4 pt-16">
        <EmptyState
          icon={Clock}
          title="Не удалось открыть табло"
          description="Проверьте сеть и попробуйте ещё раз."
          action={<Button onClick={() => void query.refetch()}>Повторить</Button>}
        />
      </div>
    );
  }

  const view = query.data;
  const teamById = new Map(view.teams.map((t) => [t.id, t]));
  const name = (id: string) => teamById.get(id)?.name ?? "Команда";
  const playing = view.rounds.find((r) => r.status === "playing") ?? null;
  const finished = view.rounds.filter((r) => r.status === "finished");
  const ready = view.teams.filter((t) => t.players.length > 0);
  const pickedTeams = ready.filter((t) => picked.includes(t.id));
  const shared =
    pickedTeams.length === 2
      ? pickedTeams[0].players
          .filter((p) => pickedTeams[1].players.some((q) => q.player_id === p.player_id))
          .map((p) => p.full_name)
      : [];

  /** A team for the scoreboard, with the names of its players who came. */
  const boardTeam = (id: string, color: string) => {
    const t = teamById.get(id);
    if (!t) return { id, name: "Команда", color };
    return { id: t.id, name: t.name, color: t.color, lineup: t.players.map((p) => p.full_name) };
  };

  const refresh = () => client.invalidateQueries({ queryKey: qk.board(token) });

  function togglePick(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 2 ? [...cur, id] : [cur[1], id]));
  }

  async function start() {
    const [a, b] = pickedTeams;
    if (!a || !b) return;
    setBusy(true);
    setError(null);
    try {
      const id = await boardService.start(token, a.id, b.id);
      const now = new Date().toISOString();
      setPicking(false);
      setBoard({
        id, game_id: view.game.id, team_a_id: a.id, team_b_id: b.id, score_a: null, score_b: null,
        status: "playing", started_at: now, finished_at: null, updated_at: now,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg.includes("game_rounds_one_playing") ? "Партию уже начали — откройте её" : msg || "Не удалось начать");
      setPicking(false);
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-background px-4 pb-10 pt-6">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{view.game.title?.trim() || formatDateHeadingRu(view.game.game_date)}</h1>
            <p className="mt-1 text-sm text-muted">
              Табло вечера · {formatTimeOrTbd(view.game.start_time, view.game.end_time)}
            </p>
          </div>
          <Link
            to={`/games/${view.game.id}/view`}
            className="-mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground"
          >
            К игре
          </Link>
        </div>

        {error && (
          <div className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">{error}</div>
        )}

        {playing ? (
          <div className="rounded-[20px] bg-surface-secondary p-4">
            <p className="text-sm font-semibold">
              Идёт: {name(playing.team_a_id)} — {name(playing.team_b_id)}
            </p>
            <p className="mt-2 text-center text-4xl font-bold tabular-nums">
              {playing.score_a ?? 0} : {playing.score_b ?? 0}
            </p>
            <Button className="mt-3 w-full" onClick={() => setBoard(playing)}>
              Продолжить счёт
            </Button>
          </div>
        ) : (
          <div>
            <Pill
              variant="primary"
              disabled={ready.length < 2}
              onClick={() => {
                setPicked(ready.length === 2 ? ready.map((t) => t.id) : []);
                setPicking(true);
              }}
            >
              <Play />
              Новая партия
            </Pill>
            {ready.length < 2 && (
              <p className="mt-2 text-xs text-muted">Нужно две команды с отмеченными «пришёл» — их собирает админ.</p>
            )}
          </div>
        )}

        <section>
          <h2 className="mb-2 text-base font-semibold">Команды</h2>
          {view.teams.length === 0 ? (
            <p className="text-sm text-muted">Команд пока нет.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {view.teams.map((t) => (
                <div key={t.id} className="rounded-[20px] bg-surface-secondary p-3">
                  <p className="mb-2 flex items-center gap-2 font-semibold">
                    <span className={cn("size-3 rounded-full", colorOf(t.color).dot)} />
                    {t.name}
                    <span className="text-xs font-normal text-muted">{t.players.length}</span>
                  </p>
                  <ul className="flex flex-col gap-1 text-[15px]">
                    {t.players.map((p) => (
                      <li key={p.player_id} className="truncate rounded-xl bg-background px-3 py-1.5">
                        {p.full_name}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        {finished.length > 0 && (
          <section>
            <h2 className="mb-2 text-base font-semibold">Сыгранные партии</h2>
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
        )}
      </div>

      <AppModal
        isOpen={picking}
        onOpenChange={setPicking}
        title="Кто играет?"
        size="sm"
        footer={
          <Button className="w-full" disabled={busy || pickedTeams.length !== 2} onClick={() => void start()}>
            Начать
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2">
          {ready.map((t) => (
            <Pill key={t.id} variant="filter" active={picked.includes(t.id)} onClick={() => togglePick(t.id)}>
              <span className={cn("size-2.5 rounded-full", colorOf(t.color).dot)} />
              {t.name}
            </Pill>
          ))}
        </div>
        {shared.length > 0 && (
          <p className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
            {shared.join(", ")} в обеих командах — в итог партии не попадёт ни за одну.
          </p>
        )}
      </AppModal>

      {board && (
        <Scoreboard
          round={board}
          teamA={boardTeam(board.team_a_id, "blue")}
          teamB={boardTeam(board.team_b_id, "red")}
          api={api}
          onClose={() => {
            setBoard(null);
            void refresh();
          }}
          onFinished={() => {
            setBoard(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
