import { useMemo, useState } from "react";
import { ChevronDown, Play, X } from "lucide-react";
import { AppModal, Button, ConfirmDialog, IconButton, Pill } from "@/components/ui";
import { roundsService } from "@/services/roundsService";
import { isGoing } from "@/lib/payments";
import { cn } from "@/lib/utils";
import type { GameRound, GameTeam, ParticipantWithPlayer } from "@/types/domain";
import { RoundScoreSheet } from "./RoundScoreSheet";
import { colorOf } from "./teamColor";

interface RoundsPanelProps {
  gameId: string;
  teams: GameTeam[];
  participants: ParticipantWithPlayer[];
  rounds: GameRound[];
  onChanged: () => Promise<void> | void;
}

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("game_rounds_one_playing")) return "Партия уже идёт";
  return msg || "Не удалось сохранить";
}

/**
 * Rounds of a game under the current lineups: start a match of two teams,
 * enter its score, browse the finished ones. No tournament rules.
 */
export function RoundsPanel({ gameId, teams, participants, rounds, onChanged }: RoundsPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [scoring, setScoring] = useState<GameRound | null>(null);
  const [toCancel, setToCancel] = useState<GameRound | null>(null);
  const [toDelete, setToDelete] = useState<GameRound | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const name = (id: string) => teamById.get(id)?.name ?? "Команда";

  // Teams that can play: at least one going player in the current lineup.
  const ready = useMemo(() => {
    const withPlayers = new Set(participants.filter((p) => isGoing(p.status) && p.team_id).map((p) => p.team_id));
    return [...teams].sort((a, b) => a.sort_order - b.sort_order).filter((t) => withPlayers.has(t.id));
  }, [teams, participants]);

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

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startClick() {
    if (ready.length === 2) {
      void run(() => roundsService.start(gameId, ready[0].id, ready[1].id));
    } else {
      setPicked([]);
      setPicking(true);
    }
  }

  function togglePick(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 2 ? [...cur, id] : [cur[1], id]));
  }

  async function startPicked() {
    const [a, b] = ready.filter((t) => picked.includes(t.id));
    if (!a || !b) return;
    if (await run(() => roundsService.start(gameId, a.id, b.id))) setPicking(false);
  }

  return (
    <section className="mt-6">
      <h2 className="mb-3 text-base font-semibold">Партии</h2>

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
          <p className="mt-1 text-xs text-muted">Составы можно поправить выше: в партию попадут составы на момент счёта.</p>
          <Button className="mt-3 w-full" disabled={busy} onClick={() => setScoring(playing.r)}>
            Ввести счёт
          </Button>
        </div>
      ) : (
        <Pill variant="primary" className="mb-3" disabled={busy || ready.length < 2} onClick={startClick}>
          <Play />
          Начать партию
        </Pill>
      )}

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
                              <li key={p.participant_id} className="truncate">
                                {p.full_name}
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Pill size="sm" disabled={busy} onClick={() => setScoring(r)}>
                      Изменить счёт
                    </Pill>
                    <Pill size="sm" disabled={busy} onClick={() => setToDelete(r)}>
                      Удалить партию
                    </Pill>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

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
      </AppModal>

      {scoring && (
        <RoundScoreSheet
          isOpen
          teamA={teamById.get(scoring.team_a_id) ?? ({ id: scoring.team_a_id, name: "Команда" } as GameTeam)}
          teamB={teamById.get(scoring.team_b_id) ?? ({ id: scoring.team_b_id, name: "Команда" } as GameTeam)}
          initial={scoring.status === "finished" ? [scoring.score_a ?? 0, scoring.score_b ?? 0] : undefined}
          onClose={() => setScoring(null)}
          onSave={async (a, b) => {
            await roundsService.finish(scoring.id, a, b);
            setScoring(null);
            await onChanged();
          }}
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
