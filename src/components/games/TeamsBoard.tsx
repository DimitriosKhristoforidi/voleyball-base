import { ArrowLeftRight, Plus, Send, Shuffle, Users, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { gameParticipantsService, teamsService } from "@/services/gamesService";
import { computeAutoSplit } from "@/lib/teams";
import { cn } from "@/lib/utils";
import {
  nextTeamColor,
  nextTeamName,
  playerSkillTotal,
  type GameTeam,
  type ParticipantWithPlayer,
} from "@/types/domain";

interface TeamsBoardProps {
  gameId: string;
  teams: GameTeam[];
  participants: ParticipantWithPlayer[];
  onChanged: () => Promise<void> | void;
  /** Opens the group-message preview. Sending stays with the parent. */
  onSendTeams?: () => void;
  teamsSending?: boolean;
}

const TEAM_COLOR: Record<string, { dot: string; accent: string }> = {
  blue: { dot: "bg-blue-500", accent: "before:bg-blue-500" },
  red: { dot: "bg-red-500", accent: "before:bg-red-500" },
  emerald: { dot: "bg-emerald-500", accent: "before:bg-emerald-500" },
  amber: { dot: "bg-amber-500", accent: "before:bg-amber-500" },
  violet: { dot: "bg-violet-500", accent: "before:bg-violet-500" },
  rose: { dot: "bg-rose-500", accent: "before:bg-rose-500" },
  cyan: { dot: "bg-cyan-500", accent: "before:bg-cyan-500" },
  orange: { dot: "bg-orange-500", accent: "before:bg-orange-500" },
};

const pillBtn =
  "inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-opacity disabled:opacity-40";

function colorOf(color: string) {
  return TEAM_COLOR[color] ?? TEAM_COLOR.blue;
}

export function TeamsBoard({
  gameId,
  teams,
  participants,
  onChanged,
  onSendTeams,
  teamsSending = false,
}: TeamsBoardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shuffleAsk, setShuffleAsk] = useState(false);
  const [teamToRemove, setTeamToRemove] = useState<GameTeam | null>(null);

  const membersByTeam = useMemo(() => {
    const map = new Map<string, ParticipantWithPlayer[]>();
    for (const t of teams) map.set(t.id, []);
    const bench: ParticipantWithPlayer[] = [];
    for (const p of participants) {
      if (p.team_id && map.has(p.team_id)) map.get(p.team_id)!.push(p);
      else bench.push(p);
    }
    return { map, bench };
  }, [teams, participants]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }

  function addTeam() {
    void run(async () => {
      await teamsService.create({
        game_id: gameId,
        name: nextTeamName(teams.length),
        color: nextTeamColor(teams.length),
        sort_order: teams.length,
      });
    });
  }

  function removeTeam(id: string) {
    void run(() => teamsService.remove(id));
  }

  function move(participantId: string, teamId: string | null) {
    void run(() => gameParticipantsService.assignTeam(participantId, teamId));
  }

  function shuffle() {
    if (teams.length < 2) return;
    const assignments = computeAutoSplit(
      participants,
      teams.map((t) => t.id),
    );
    if (assignments.length === 0) return;
    void run(() => gameParticipantsService.assignTeamMany(assignments));
  }

  const assignedCount = teams.reduce(
    (n, t) => n + (membersByTeam.map.get(t.id)?.length ?? 0),
    0,
  );
  const canShuffle = teams.length >= 2 && participants.length > 0 && !busy;
  const canSendTeams =
    assignedCount > 0 && !busy && !teamsSending && onSendTeams != null;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          title="Отправить составы команд в Telegram-группу"
          disabled={!canSendTeams}
          onClick={onSendTeams}
          className={cn(pillBtn, "bg-accent text-accent-foreground")}
        >
          <Send className="size-4" />
          {teamsSending ? "Отправляем…" : "Составы в чат"}
        </button>
        <button
          type="button"
          title="Разбить по силе игроков (или случайно, если навыки не заданы)"
          disabled={!canShuffle}
          onClick={() => setShuffleAsk(true)}
          className={cn(pillBtn, "bg-surface-secondary text-foreground")}
        >
          <Shuffle className="size-4" />
          Разбить
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={addTeam}
          className={cn(pillBtn, "bg-surface-secondary text-foreground")}
        >
          <Plus className="size-4" />
          Команда
        </button>
      </div>

      {error && (
        <div className="mb-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">
          {error}
        </div>
      )}

      {teams.length === 0 ? (
        <div className="rounded-[20px] bg-surface-secondary px-6 py-8 text-center">
          <p className="text-sm font-medium">Команд пока нет</p>
          <p className="mt-1 text-sm text-muted">
            Создайте команды и распределите игроков из состава игры.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={addTeam}
            className={cn(pillBtn, "mt-4 bg-accent text-accent-foreground")}
          >
            <Plus className="size-4" />
            Добавить команду
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {teams.map((team) => (
            <TeamColumn
              key={team.id}
              team={team}
              members={membersByTeam.map.get(team.id) ?? []}
              teams={teams}
              busy={busy}
              onMove={move}
              onRemove={() => setTeamToRemove(team)}
            />
          ))}
          <BenchColumn
            members={membersByTeam.bench}
            teams={teams}
            busy={busy}
            onMove={move}
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={shuffleAsk}
        title="Разбить игроков по командам?"
        description="Текущий состав команд будет заменён. Игроков без навыков распределит случайно."
        confirmLabel="Разбить"
        onConfirm={shuffle}
        onClose={() => setShuffleAsk(false)}
      />
      <ConfirmDialog
        isOpen={teamToRemove != null}
        title={
          teamToRemove
            ? `Убрать ${teamToRemove.name}?`
            : "Убрать команду?"
        }
        description="Игроки этой команды останутся в игре и перейдут на скамейку."
        destructive
        confirmLabel="Убрать"
        onConfirm={() => {
          if (teamToRemove) removeTeam(teamToRemove.id);
        }}
        onClose={() => setTeamToRemove(null)}
      />
    </section>
  );
}

interface TeamColumnProps {
  team: GameTeam;
  members: ParticipantWithPlayer[];
  teams: GameTeam[];
  busy: boolean;
  onMove: (participantId: string, teamId: string | null) => void;
  onRemove: () => void;
}

function TeamColumn({
  team,
  members,
  teams,
  busy,
  onMove,
  onRemove,
}: TeamColumnProps) {
  const c = colorOf(team.color);
  const skillTotal = members.reduce(
    (acc, m) => acc + playerSkillTotal(m.player),
    0,
  );
  return (
    <div
      className="flex min-w-0 flex-col rounded-[20px] bg-surface-secondary"
    >
      <div className="flex items-center justify-between gap-2 py-1 pl-4 pr-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("size-3 shrink-0 rounded-full", c.dot)} />
          <span className="truncate text-base font-semibold">{team.name}</span>
          <span className="text-xs text-muted">{members.length}</span>
          {skillTotal > 0 && (
            <span
              className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted"
              title="Суммарная сила команды"
            >
              сила {skillTotal}
            </span>
          )}
        </div>
        <button
          type="button"
          className="flex size-11 items-center justify-center rounded-full text-muted hover:text-foreground disabled:opacity-40"
          aria-label={`Убрать ${team.name}`}
          disabled={busy}
          onClick={onRemove}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex min-h-16 flex-col gap-1.5 px-2 pb-2">
        {members.length === 0 ? (
          <p className="px-1 py-3 text-center text-xs text-muted">
            Нет игроков. Нажмите стрелки у игрока на скамейке.
          </p>
        ) : (
          members.map((m) => (
            <MemberRow
              key={m.id}
              member={m}
              busy={busy}
              currentTeamId={team.id}
              teams={teams}
              onMove={onMove}
            />
          ))
        )}
      </div>
    </div>
  );
}

interface BenchColumnProps {
  members: ParticipantWithPlayer[];
  teams: GameTeam[];
  busy: boolean;
  onMove: (participantId: string, teamId: string | null) => void;
}

function BenchColumn({ members, teams, busy, onMove }: BenchColumnProps) {
  return (
    <div className="flex min-w-0 flex-col rounded-[20px] border-[1.5px] border-dashed border-border">
      <div className="flex h-[52px] items-center gap-2 px-4">
        <Users className="size-4 text-muted" />
        <span className="truncate text-sm font-semibold text-muted">
          На скамейке
        </span>
        <span className="text-xs text-muted">{members.length}</span>
      </div>
      <div className="flex min-h-16 flex-col gap-1.5 px-2 pb-2">
        {members.length === 0 ? (
          <p className="px-1 py-3 text-center text-xs text-muted">
            Все игроки распределены
          </p>
        ) : (
          members.map((m) => (
            <MemberRow
              key={m.id}
              member={m}
              busy={busy}
              currentTeamId={null}
              teams={teams}
              onMove={onMove}
            />
          ))
        )}
      </div>
    </div>
  );
}

interface MemberRowProps {
  member: ParticipantWithPlayer;
  busy: boolean;
  currentTeamId: string | null;
  teams: GameTeam[];
  onMove: (participantId: string, teamId: string | null) => void;
}

function MemberRow({
  member,
  busy,
  currentTeamId,
  teams,
  onMove,
}: MemberRowProps) {
  return (
    <div className="flex items-center justify-between gap-1 rounded-xl bg-background py-0.5 pl-3 pr-0.5">
      <span className="truncate text-[15px]">{member.player.full_name}</span>
      <MoveMenu
        label={member.player.full_name}
        currentTeamId={currentTeamId}
        teams={teams}
        disabled={busy}
        onMove={(teamId) => onMove(member.id, teamId)}
      />
    </div>
  );
}

interface MoveMenuProps {
  label: string;
  currentTeamId: string | null;
  teams: GameTeam[];
  disabled: boolean;
  onMove: (teamId: string | null) => void;
}

/**
 * Custom (non-Radix) dropdown that reliably opens on touch and in an installed
 * PWA. The menu is portaled to <body> with fixed positioning so the parent
 * column's `overflow-hidden` cannot clip it.
 */
function MoveMenu({
  label,
  currentTeamId,
  teams,
  disabled,
  onMove,
}: MoveMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const options = teams.filter((t) => t.id !== currentTeamId);
  const itemCount = options.length + (currentTeamId !== null ? 1 : 0);

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuW = 192;
    const gap = 6;
    const estH = 34 + itemCount * 38 + 8;
    let left = rect.right - menuW;
    left = Math.max(8, Math.min(left, window.innerWidth - menuW - 8));
    const below = rect.bottom + gap;
    const top =
      below + estH > window.innerHeight - 8 && rect.top - gap - estH > 8
        ? rect.top - gap - estH
        : below;
    setPos({ top, left });
  }, [itemCount]);

  useLayoutEffect(() => {
    if (open) reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;
    const focusId = window.requestAnimationFrame(() => {
      menuRef.current
        ?.querySelector<HTMLButtonElement>("[role='menuitem']")
        ?.focus();
    });
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.cancelAnimationFrame(focusId);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, reposition]);

  function select(teamId: string | null) {
    setOpen(false);
    onMove(teamId);
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-muted hover:text-foreground disabled:opacity-40"
        aria-label={`Переместить: ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <ArrowLeftRight className="size-4" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: "fixed", top: pos.top, left: pos.left }}
            className="z-50 min-w-48 overflow-hidden rounded-2xl border border-border bg-popover p-1 text-popover-foreground shadow-lg animate-popover"
          >
            <div className="px-2.5 py-1.5 text-xs font-medium text-muted">
              Переместить в
            </div>
            {options.map((t) => (
              <MenuButton key={t.id} onSelect={() => select(t.id)}>
                <span
                  className={cn("size-2.5 rounded-full", colorOf(t.color).dot)}
                />
                {t.name}
              </MenuButton>
            ))}
            {currentTeamId !== null && (
              <>
                <div className="-mx-1 my-1 h-px bg-border" />
                <MenuButton onSelect={() => select(null)}>
                  <Users className="size-4" />
                  На скамейку
                </MenuButton>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function MenuButton({
  onSelect,
  children,
}: {
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex min-h-11 w-full cursor-pointer select-none items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-accent-soft hover:text-accent-soft-foreground focus-visible:bg-accent-soft focus-visible:text-accent-soft-foreground [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {children}
    </button>
  );
}
