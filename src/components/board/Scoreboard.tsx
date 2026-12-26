import { ArrowLeftRight, Ban, Check, ChevronLeft, Maximize, RotateCcw, Undo2, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppModal, ConfirmDialog, IconButton, ScorePad } from "@/components/ui";
import { RoundScoreSheet } from "@/components/games/RoundScoreSheet";
import { colorOf } from "@/components/games/teamColor";
import {
  boardGoneText,
  boardReducer,
  initBoard,
  pickStartScore,
  type BoardAction,
  type BoardApi,
  type BoardState,
} from "@/lib/scoreboard";
import {
  clearLocalScore,
  createScoreSaver,
  pruneLocalScores,
  readLocalScore,
  writeLocalScore,
  type SaveStatus,
} from "@/lib/scoreSaver";
import { cn } from "@/lib/utils";
import type { GameRound, GameTeam } from "@/types/domain";

type Team = {
  id: string;
  name: string;
  color: string;
  /** Names of the players in the lineup who came; shown on «Составы». */
  lineup?: string[];
};

interface ScoreboardProps {
  /** The playing round. Left out: the free scoreboard, nothing is saved to the server. */
  round?: Omit<GameRound, "players">;
  teamA: Team;
  teamB: Team;
  api?: BoardApi;
  /** Live board: the last score, so the game screen can show it before the next fetch. */
  onClose: (score?: { a: number; b: number }) => void;
  onFinished?: () => void;
}

const FREE = "free";

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Сохранено",
  saving: "Сохраняем…",
  offline: "Нет сети, повторим",
  stopped: "Счёт не сохраняется",
};

function startState(round: ScoreboardProps["round"]): { state: BoardState; fromLocal: boolean } {
  if (!round) {
    const local = readLocalScore(FREE);
    return { state: initBoard(local?.a ?? 0, local?.b ?? 0), fromLocal: false };
  }
  const s = pickStartScore(
    { a: round.score_a, b: round.score_b, updatedAt: round.updated_at },
    readLocalScore(round.id),
  );
  return { state: initBoard(s.a, s.b), fromLocal: s.fromLocal };
}

/** Full-screen scoreboard: tap or swipe a half, undo, swap sides, finish. */
export function Scoreboard({ round, teamA, teamB, api, onClose, onFinished }: ScoreboardProps) {
  const live = round != null && api != null;
  const [start] = useState(() => startState(round));
  const [state, setState] = useState<BoardState>(start.state);
  const stateRef = useRef(state);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [finishing, setFinishing] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const [showLineups, setShowLineups] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);

  const saverRef = useRef<ReturnType<typeof createScoreSaver> | null>(null);
  useEffect(() => {
    if (!live) return;
    const saver = createScoreSaver({
      roundId: round.id,
      save: (a, b) => api.setScore(round.id, a, b),
      onStatus: setStatus,
      isFinal: (err) => {
        const text = boardGoneText(err);
        if (text) setGone(text);
        return text != null;
      },
    });
    saverRef.current = saver;
    // The device had a fresher score than the server: send it now.
    if (start.fromLocal) saver.push(start.state.a, start.state.b);
    return () => {
      saver.dispose();
      saverRef.current = null;
    };
    // One saver per round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, round?.id]);

  useWakeLock();
  useEffect(() => pruneLocalScores(), []);

  function apply(action: BoardAction) {
    const prev = stateRef.current;
    const next = boardReducer(prev, action);
    if (next === prev) return;
    stateRef.current = next;
    setState(next);
    if (next.a === prev.a && next.b === prev.b) return;
    if (live) saverRef.current?.push(next.a, next.b);
    else writeLocalScore(FREE, next.a, next.b);
  }

  async function finish(a: number, b: number) {
    if (!live) return;
    apply({ type: "set", a, b });
    await saverRef.current?.flush();
    try {
      await api.finish(round.id, a, b);
    } catch (err) {
      const text = boardGoneText(err);
      throw text ? new Error(text) : err;
    }
    saverRef.current?.dispose();
    clearLocalScore(round.id);
    setFinishing(false);
    onFinished?.();
  }

  async function cancelRound() {
    if (!live) return;
    setError(null);
    try {
      await api.cancel(round.id);
      saverRef.current?.dispose();
      clearLocalScore(round.id);
      onFinished?.();
    } catch (err) {
      setError(boardGoneText(err) ?? (err instanceof Error && err.message ? err.message : "Не удалось отменить"));
    }
  }

  async function close() {
    const flushing = saverRef.current?.flush();
    if (flushing) await Promise.race([flushing, new Promise((r) => setTimeout(r, 1000))]);
    onClose(live ? { a: stateRef.current.a, b: stateRef.current.b } : undefined);
  }

  const pads = [
    { side: "a" as const, team: teamA, value: state.a },
    { side: "b" as const, team: teamB, value: state.b },
  ];
  if (state.swapped) pads.reverse();

  const hasLineups = (teamA.lineup?.length ?? 0) + (teamB.lineup?.length ?? 0) > 0;

  const canFullscreen =
    typeof document !== "undefined" &&
    typeof document.documentElement.requestFullscreen === "function" &&
    !(navigator as Navigator & { standalone?: boolean }).standalone;

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-1 px-2 py-1">
        <IconButton variant="ghost" label="Закрыть" onClick={() => void close()}>
          <ChevronLeft />
        </IconButton>
        {canFullscreen && (
          <IconButton
            variant="ghost"
            label="На весь экран"
            onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}
          >
            <Maximize />
          </IconButton>
        )}
        <span className={cn("min-w-0 flex-1 text-sm", status === "stopped" ? "text-danger" : "truncate text-muted")}>
          {!live
            ? "Счёт не сохраняется"
            : status === "stopped" && gone
              ? `${gone} — счёт не сохраняется`
              : STATUS_TEXT[status]}
        </span>
        {hasLineups && (
          <IconButton variant="ghost" label="Составы" onClick={() => setShowLineups(true)}>
            <Users />
          </IconButton>
        )}
        {live ? (
          <IconButton variant="ghost" label="Отменить партию" onClick={() => setAskCancel(true)}>
            <Ban />
          </IconButton>
        ) : (
          <IconButton variant="ghost" label="Сбросить" onClick={() => setAskReset(true)}>
            <RotateCcw />
          </IconButton>
        )}
      </div>

      {error && <p className="px-4 pb-1 text-sm text-danger">{error}</p>}

      <div className="flex min-h-0 flex-1 flex-col gap-1 px-1 landscape:flex-row">
        {pads.map((p) => (
          <ScorePad
            key={p.side}
            label={p.team.name}
            value={p.value}
            colorClass={cn(colorOf(p.team.color).pad, "rounded-[20px]")}
            onPoint={(delta) => apply({ type: "point", side: p.side, delta })}
          />
        ))}
      </div>

      <div className="flex items-stretch gap-1 px-2 py-2">
        <BarButton label="Отменить" disabled={state.history.length === 0} onClick={() => apply({ type: "undo" })}>
          <Undo2 />
        </BarButton>
        <BarButton label="Стороны" onClick={() => apply({ type: "swap" })}>
          <ArrowLeftRight />
        </BarButton>
        {live && (
          <BarButton label="Завершить" primary onClick={() => setFinishing(true)}>
            <Check />
          </BarButton>
        )}
      </div>

      {hasLineups && (
        <AppModal isOpen={showLineups} onOpenChange={setShowLineups} title="Составы" size="sm">
          <div className="grid grid-cols-2 gap-4 pb-2">
            {pads.map((p) => (
              <Lineup key={p.side} team={p.team} />
            ))}
          </div>
        </AppModal>
      )}
      {live && (
        <RoundScoreSheet
          isOpen={finishing}
          teamA={teamA as GameTeam}
          teamB={teamB as GameTeam}
          initial={[state.a, state.b]}
          onSave={finish}
          onClose={() => setFinishing(false)}
        />
      )}
      <ConfirmDialog
        isOpen={askCancel}
        title="Отменить партию?"
        description="Партия и её счёт будут удалены."
        destructive
        confirmLabel="Отменить партию"
        cancelLabel="Не отменять"
        onConfirm={cancelRound}
        onClose={() => setAskCancel(false)}
      />
      <ConfirmDialog
        isOpen={askReset}
        title="Сбросить счёт?"
        confirmLabel="Сбросить счёт"
        onConfirm={() => {
          const fresh = initBoard(0, 0);
          stateRef.current = fresh;
          setState(fresh);
          writeLocalScore(FREE, 0, 0);
        }}
        onClose={() => setAskReset(false)}
      />
    </div>,
    document.body,
  );
}

function Lineup({ team }: { team: Team }) {
  const names = team.lineup ?? [];
  return (
    <section className="min-w-0">
      <h3 className="mb-1 flex items-center gap-2 font-semibold">
        <span className={cn("size-2.5 shrink-0 rounded-full", colorOf(team.color).dot)} />
        <span className="truncate">{team.name}</span>
      </h3>
      {names.length === 0 ? (
        <p className="py-1.5 text-sm text-muted">Никого</p>
      ) : (
        <ul>
          {names.map((n, i) => (
            <li key={i} className="border-b border-border py-1.5 text-[15px] break-words last:border-b-0">
              {n}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BarButton({
  label,
  onClick,
  disabled,
  primary,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full text-[15px] font-medium transition-[scale,opacity] active:scale-[0.97] disabled:opacity-40 [&_svg]:size-5",
        primary ? "bg-accent text-accent-foreground" : "bg-surface-secondary",
      )}
    >
      {children}
      {label}
    </button>
  );
}

/** Keeps the screen on while the scoreboard is open (where the browser allows). */
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let lock: Sentinel | null = null;
    let alive = true;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock
        ?.request("screen")
        .then((l) => {
          if (alive) lock = l;
          else void l.release();
        })
        .catch(() => {});
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, []);
}
