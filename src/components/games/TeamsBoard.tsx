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
import { ConfirmDialog, IconButton, Pill } from "@/components/ui";
import { gameParticipantsService, teamsService } from "@/services/gamesService";
import { canPlay, computeAutoSplit, playerStrengths, teamStrength } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { colorOf } from "./teamColor";
import {
  nextTeamColor,
  nextTeamName,
  type GameTeam,
  type ParticipantWithPlayer,
  type SkillValues,
} from "@/types/domain";

interface TeamsBoardProps {
  gameId: string;
  /** Effective skills per player id; used for balancing and team strength. */
  skillsByPlayer?: ReadonlyMap<string, SkillValues>;
  teams: GameTeam[];
  participants: ParticipantWithPlayer[];
  onChanged: () => Promise<void> | void;
  /**
   * Moves players between teams. When given, the parent shows the move at
   * once and saves in the background: the board never locks for it.
   */
  onAssign?: (assignments: { participantId: string; teamId: string | null }[]) => Promise<void>;
  /** Opens the group-message preview. Sending stays with the parent. */
  onSendTeams?: () => void;
  teamsSending?: boolean;
}


export function TeamsBoard({
  gameId,
  teams,
  participants: allParticipants,
  onChanged,
  onAssign,
  onSendTeams,
  teamsSending = false,
  skillsByPlayer,
}: TeamsBoardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shuffleAsk, setShuffleAsk] = useState(false);
  const [teamToRemove, setTeamToRemove] = useState<GameTeam | null>(null);

  // Only players marked «пришёл»: the rest never reach the board, even with a
  // team left over from before.
  const participants = useMemo(() => allParticipants.filter((p) => canPlay(p.status)), [allParticipants]);

  // Same strengths the auto split uses (unrated = average of the rated).
  const strengths = useMemo(() => playerStrengths(participants, skillsByPlayer), [participants, skillsByPlayer]);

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
      const msg = err instanceof Error ? err.message : "";
      // Rounds keep their teams: the database refuses to delete one that played.
      setError(msg.includes("game_rounds_team") ? "Команда уже играла в партиях" : msg || "Не удалось сохранить");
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

  function assign(assignments: { participantId: string; teamId: string | null }[]) {
    if (!onAssign) {
      void run(() => gameParticipantsService.assignTeamMany(assignments));
      return;
    }
    setError(null);
    onAssign(assignments).catch((err: unknown) => {
      setError(err instanceof Error && err.message ? err.message : "Не удалось сохранить");
    });
  }

  function move(participantId: string, teamId: string | null) {
    if (!onAssign) {
      void run(() => gameParticipantsService.assignTeam(participantId, teamId));
      return;
    }
    assign([{ participantId, teamId }]);
  }

  function shuffle() {
    if (teams.length < 2) return;
    // Everyone goes in: the split also takes dropped-out players off their old team.
    const assignments = computeAutoSplit(
      allParticipants,
      teams.map((t) => t.id),
      skillsByPlayer,
    );
    if (assignments.length === 0) return;
    assign(assignments);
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
        <Pill
          variant="primary"
          title="Отправить составы команд в Telegram-группу"
          disabled={!canSendTeams}
          onClick={onSendTeams}
        >
          <Send />
          {teamsSending ? "Отправляем…" : "Составы в чат"}
        </Pill>
        <Pill
          title="Разбить по силе игроков (или случайно, если навыки не заданы)"
          disabled={!canShuffle}
          onClick={() => setShuffleAsk(true)}
        >
          <Shuffle />
          Разбить
        </Pill>
        <Pill disabled={busy} onClick={addTeam}>
          <Plus />
          Команда
        </Pill>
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
          <Pill variant="primary" className="mt-4" disabled={busy} onClick={addTeam}>
            <Plus />
            Добавить команду
          </Pill>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {teams.map((team) => (
            <TeamColumn
              key={team.id}
              team={team}
              members={membersByTeam.map.get(team.id) ?? []}
              strengths={strengths}
              teams={teams}
              busy={busy}
              onMove={move}
              onRemove={() => setTeamToRemove(team)}
            />
          ))}
          <BenchColumn
            members={membersByTeam.bench}
            emptyText={participants.length === 0 ? "Отметьте на вкладке «Игроки», кто пришёл" : "Все игроки распределены"}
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
  strengths: ReadonlyMap<string, number>;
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
  strengths,
  teams,
  busy,
  onMove,
  onRemove,
}: TeamColumnProps) {
  const c = colorOf(team.color);
  const skillTotal = teamStrength(members.map((m) => m.id), strengths);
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
        <IconButton variant="ghost" label={`Убрать ${team.name}`} disabled={busy} onClick={onRemove}>
          <X />
        </IconButton>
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
  emptyText: string;
  teams: GameTeam[];
  busy: boolean;
  onMove: (participantId: string, teamId: string | null) => void;
}

function BenchColumn({ members, emptyText, teams, busy, onMove }: BenchColumnProps) {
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
            {emptyText}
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
      <IconButton
        ref={triggerRef}
        variant="ghost"
        className="touch-manipulation"
        label={`Переместить: ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <ArrowLeftRight className="!size-4" />
      </IconButton>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: "fixed", top: pos.top, left: pos.left }}
            className="z-50 min-w-48 overflow-hidden rounded-2xl border border-border bg-popover p-1 text-popover-foreground shadow-lg anim-pop-in"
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
