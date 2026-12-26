import { roundWinsLine } from "@/lib/roundWins";
import { useMemo, useState } from "react";
import { ChevronDown, Maximize2, Play, QrCode as QrIcon, X } from "lucide-react";
import { ActionBar, AppModal, Button, ButtonStack, ConfirmDialog, IconButton, Pill } from "@/components/ui";
import { roundsService } from "@/services/roundsService";
import { canPlay } from "@/lib/teams";
import { cn } from "@/lib/utils";
import type { GameRound, GameTeam, GameTeamWithMembers, ParticipantWithPlayer } from "@/types/domain";
import { Scoreboard } from "@/components/board/Scoreboard";
import { boardGoneText, type BoardApi } from "@/lib/scoreboard";
import { BoardLinkSheet } from "./BoardLinkSheet";
import { RoundScoreSheet } from "./RoundScoreSheet";
import { colorOf } from "./teamColor";

interface RoundsPanelProps {
  gameId: string;
  teams: GameTeamWithMembers[];
  participants: ParticipantWithPlayer[];
  rounds: GameRound[];
  onChanged: () => Promise<void> | void;
  /** The scoreboard closed with this score: show it at once. */
  onScore?: (roundId: string, a: number, b: number) => void;
  /** «Табло на вечер»; left out for a cancelled game. */
  boardLink?: { token: string | null; issue: () => Promise<string> };
  /** The scoreboard opened or closed (the page pauses the live polling). */
  onBoardOpenChange?: (open: boolean) => void;
}

/** Admin keeps score straight in the database. */
const adminApi: BoardApi = {
  setScore: (id, a, b) => roundsService.setScore(id, a, b),
  finish: (id, a, b) => roundsService.finish(id, a, b),
  cancel: (id) => roundsService.remove(id),
};

type PlayingRound = Omit<GameRound, "players">;

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("game_rounds_one_playing")) return "Партия уже идёт";
  return boardGoneText(err) ?? (msg || "Не удалось сохранить");
}

/** Another admin changed the rounds meanwhile: the screen is stale, reload it. */
function isStaleRounds(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return msg.includes("game_rounds_one_playing") || boardGoneText(err) != null;
}

/**
 * Rounds of a game under the current lineups: start a match of two teams,
 * enter its score, browse the finished ones. No tournament rules.
 */
export function RoundsPanel({
  gameId,
  teams,
  participants,
  rounds,
  onChanged,
  onScore,
  boardLink,
  onBoardOpenChange,
}: RoundsPanelProps) {
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState<PlayingRound | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  function openBoard(r: PlayingRound | null) {
    setBoard(r);
    onBoardOpenChange?.(r != null);
  }

  /** Start a round and go straight to its scoreboard. */
  async function startRound(a: string, b: string): Promise<boolean> {
    const started = { id: "" };
    const ok = await run(async () => {
      started.id = await roundsService.start(gameId, a, b);
    });
    const id = started.id;
    if (ok && id) {
      const now = new Date().toISOString();
      openBoard({
        id, game_id: gameId, team_a_id: a, team_b_id: b, score_a: null, score_b: null,
        status: "playing", started_at: now, finished_at: null, updated_at: now,
      });
    }
    return ok;
  }
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [scoring, setScoring] = useState<GameRound | null>(null);
  const [toCancel, setToCancel] = useState<GameRound | null>(null);
  const [toDelete, setToDelete] = useState<GameRound | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const name = (id: string) => teamById.get(id)?.name ?? "Команда";

  // Teams that can play: at least one player marked «пришёл» in the lineup.
  const ready = useMemo(() => {
    const playing = new Set(participants.filter((p) => canPlay(p.status)).map((p) => p.player_id));
    return [...teams]
      .sort((a, b) => a.sort_order - b.sort_order)
      .filter((t) => t.members.some((id) => playing.has(id)));
  }, [teams, participants]);
  const playingIds = useMemo(
    () => new Set(participants.filter((p) => canPlay(p.status)).map((p) => p.player_id)),
    [participants],
  );
  const nameOf = useMemo(() => new Map(participants.map((p) => [p.player_id, p.player.full_name])), [participants]);

  /** A team for the scoreboard, with the names of its players who came. */
  function boardTeam(id: string, color: string) {
    const t = teamById.get(id);
    if (!t) return { id, name: "Команда", color };
    const lineup = t.members.filter((m) => playingIds.has(m)).map((m) => nameOf.get(m) ?? "Игрок");
    return { id: t.id, name: t.name, color: t.color, lineup };
  }

  /** Players in both teams: finish_round leaves them out of the round. */
  function sharedNames(a: GameTeamWithMembers, b: GameTeamWithMembers): string[] {
    const inB = new Set(b.members);
    return a.members.filter((id) => inB.has(id) && playingIds.has(id)).map((id) => nameOf.get(id) ?? "Игрок");
  }

  // Numbered by start time; shown newest first.
  const numbered = useMemo(
    () =>
      [...rounds]
        .sort((a, b) => a.started_at.localeCompare(b.started_at))
        .map((r, i) => ({ r, n: i + 1 })),
    [rounds],
  );
  const playing = numbered.find(({ r }) => r.status === "playing");
  const finished = numbered.filter(({ r }) => r.status === "finished").reverse();
  const wins = roundWinsLine(rounds, name);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
      return true;
    } catch (err) {
      setError(errorText(err));
      if (isStaleRounds(err)) void onChanged();
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startClick() {
    if (ready.length === 2 && sharedNames(ready[0], ready[1]).length === 0) {
      void startRound(ready[0].id, ready[1].id);
    } else {
      setPicked(ready.length === 2 ? [ready[0].id, ready[1].id] : []);
      setPicking(true);
    }
  }

  function togglePick(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 2 ? [...cur, id] : [cur[1], id]));
  }

  const pickedTeams = ready.filter((t) => picked.includes(t.id));
  const shared = pickedTeams.length === 2 ? sharedNames(pickedTeams[0], pickedTeams[1]) : [];

  async function startPicked() {
    const [a, b] = ready.filter((t) => picked.includes(t.id));
    if (!a || !b) return;
    if (await startRound(a.id, b.id)) setPicking(false);
  }

  return (
    // Fills the tab so the action bar sits at the bottom of the screen.
    <section className="flex flex-1 flex-col">

      {error && (
        <div className="mb-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">{error}</div>
      )}

      {playing ? (
        <div className="mb-3 rounded-[20px] bg-surface-secondary p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">
              Партия {playing.n} · идёт: {name(playing.r.team_a_id)} — {name(playing.r.team_b_id)}
            </p>
            <IconButton variant="ghost" label="Отменить партию" disabled={busy} onClick={() => setToCancel(playing.r)}>
              <X />
            </IconButton>
          </div>
          <p className="mt-2 text-center text-4xl font-bold tabular-nums">
            {playing.r.score_a ?? 0} : {playing.r.score_b ?? 0}
          </p>
          <p className="mt-1 text-xs text-muted">В партию попадут составы команд на момент завершения.</p>
        </div>
      ) : null}

      {wins && <p className="text-sm text-muted">Победы: {wins}</p>}

      {finished.length === 0 && !playing && (
        <p className="text-sm text-muted">Сыгранных партий пока нет.</p>
      )}

      <div className="flex flex-col gap-1.5">
        {finished.map(({ r, n }) => {
          const open = openId === r.id;
          const aWon = (r.score_a ?? 0) > (r.score_b ?? 0);
          const label = `Партия ${n} · ${name(r.team_a_id)} ${r.score_a} : ${r.score_b} ${name(r.team_b_id)}`;
          return (
            <div key={r.id} className="rounded-2xl bg-surface-secondary">
              <button
                type="button"
                aria-label={label}
                aria-expanded={open}
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm"
                onClick={() => setOpenId(open ? null : r.id)}
              >
                <span className="text-muted">Партия {n}</span>
                <span className={cn("min-w-0 truncate", aWon && "font-semibold")}>{name(r.team_a_id)}</span>
                <span className="shrink-0 tabular-nums">
                  {r.score_a} : {r.score_b}
                </span>
                <span className={cn("min-w-0 truncate", !aWon && "font-semibold")}>{name(r.team_b_id)}</span>
                <ChevronDown className={cn("ml-auto size-4 shrink-0 text-muted transition-[rotate]", open && "rotate-180")} />
              </button>
              {open && (
                <div className="px-4 pb-3">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {[r.team_a_id, r.team_b_id].map((tid) => (
                      <div key={tid} className="min-w-0">
                        <p className="mb-1 flex items-center gap-1.5 font-medium">
                          <span className={cn("size-2.5 rounded-full", colorOf(teamById.get(tid)?.color ?? "blue").dot)} />
                          {name(tid)}
                        </p>
                        <ul className="text-muted">
                          {r.players
                            .filter((p) => p.team_id === tid)
                            .map((p) => (
                              <li key={p.player_id} className="truncate">
                                {p.full_name}
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <ButtonStack className="mt-3">
                    <Button variant="secondary" className="bg-background hover:bg-border" disabled={busy} onClick={() => setScoring(r)}>
                      Изменить счёт
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setToDelete(r)}>
                      Удалить партию
                    </Button>
                  </ButtonStack>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex-1" />
      {/* Same place as «Напомнить в чат» on the «Игроки» tab. */}
      <ActionBar>
        {playing ? (
          <Button size="lg" className="flex-1" disabled={busy} onClick={() => openBoard(playing.r)}>
            <Maximize2 />
            Табло
          </Button>
        ) : (
          <Button size="lg" className="flex-1" disabled={busy || ready.length < 2} onClick={startClick}>
            <Play />
            Начать партию
          </Button>
        )}
        {boardLink && (
          <IconButton label="Табло на вечер" size={52} onClick={() => setLinkOpen(true)}>
            <QrIcon />
          </IconButton>
        )}
      </ActionBar>

      <AppModal
        isOpen={picking}
        onOpenChange={setPicking}
        title="Кто играет?"
        size="sm"
        footer={
          <Button className="w-full" disabled={busy || picked.length !== 2} onClick={() => void startPicked()}>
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

      {scoring && (
        <RoundScoreSheet
          isOpen
          teamA={teamById.get(scoring.team_a_id) ?? ({ id: scoring.team_a_id, name: "Команда" } as GameTeam)}
          teamB={teamById.get(scoring.team_b_id) ?? ({ id: scoring.team_b_id, name: "Команда" } as GameTeam)}
          initial={scoring.status === "finished" ? [scoring.score_a ?? 0, scoring.score_b ?? 0] : undefined}
          onClose={() => setScoring(null)}
          onSave={async (a, b) => {
            try {
              await roundsService.finish(scoring.id, a, b);
            } catch (err) {
              if (!isStaleRounds(err)) throw err;
              // Deleted or cancelled on another device: close the sheet, say so, reload.
              setScoring(null);
              setError(errorText(err));
              void onChanged();
              return;
            }
            setScoring(null);
            await onChanged();
          }}
        />
      )}

      {board && (
        <Scoreboard
          round={board}
          teamA={boardTeam(board.team_a_id, "blue")}
          teamB={boardTeam(board.team_b_id, "red")}
          api={adminApi}
          onClose={(score) => {
            if (score) onScore?.(board.id, score.a, score.b);
            openBoard(null);
            void onChanged();
          }}
          onFinished={() => {
            openBoard(null);
            void onChanged();
          }}
        />
      )}
      {boardLink && (
        <BoardLinkSheet
          isOpen={linkOpen}
          token={boardLink.token}
          onIssue={boardLink.issue}
          onClose={() => setLinkOpen(false)}
        />
      )}

      <ConfirmDialog
        isOpen={toCancel != null}
        title="Отменить партию?"
        description="Партия не попадёт в историю."
        destructive
        confirmLabel="Отменить партию"
        onClose={() => setToCancel(null)}
        onConfirm={() => {
          if (toCancel) void run(() => roundsService.remove(toCancel.id));
        }}
      />
      <ConfirmDialog
        isOpen={toDelete != null}
        title="Удалить партию?"
        description="Счёт и составы этой партии пропадут из истории и статистики."
        destructive
        confirmLabel="Удалить"
        onClose={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) void run(() => roundsService.remove(toDelete.id));
        }}
      />
    </section>
  );
}
