import { PLAYER_ALL_SKILL_FIELDS } from "@/types/domain";
import { plural } from "@/lib/plural";
import { Copy, Plus, Send, Shuffle, UserPen, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionBar, Button, ConfirmDialog, IconButton } from "@/components/ui";
import { teamsService } from "@/services/gamesService";
import { canPlay, playerStrengths, splitPlayers, teamCountFor, teamStrength } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { colorOf } from "./teamColor";
import { SendTeamsSheet } from "./SendTeamsSheet";
import { TeamMembersSheet } from "./TeamMembersSheet";
import {
  nextTeamColor,
  nextTeamName,
  type GameTeamWithMembers,
  type ParticipantWithPlayer,
  type SkillValues,
} from "@/types/domain";
import { formatDecimal } from "@/lib/number";

interface TeamsBoardProps {
  gameId: string;
  teams: GameTeamWithMembers[];
  participants: ParticipantWithPlayer[];
  /** Teams that already played a round: «Составы в чат» leaves them unchecked. */
  playedTeamIds?: ReadonlySet<string>;
  /** Effective skills per player id; used for the split and team strength. */
  skillsByPlayer?: ReadonlyMap<string, SkillValues>;
  /** Puts a player in a team or takes them out; the parent shows it at once. */
  onToggleMember: (teamId: string, playerId: string, on: boolean) => Promise<void>;
  /** After teams are created or removed. */
  onChanged: () => Promise<void> | void;
  /** Opens the group-message preview for the chosen teams. */
  onSendTeams?: (teamIds: string[]) => void;
  teamsSending?: boolean;
}

const NO_TEAMS: ReadonlySet<string> = new Set();

/**
 * Teams are standalone variants: any number, any size, one player may be in
 * several. «Разбить» adds a new set and keeps the old ones.
 */
export function TeamsBoard({
  gameId,
  teams,
  participants,
  playedTeamIds = NO_TEAMS,
  skillsByPlayer,
  onToggleMember,
  onChanged,
  onSendTeams,
  teamsSending = false,
}: TeamsBoardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [splitAsk, setSplitAsk] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [teamToRemove, setTeamToRemove] = useState<GameTeamWithMembers | null>(null);

  const attended = useMemo(() => participants.filter((p) => canPlay(p.status)), [participants]);
  const attendedIds = useMemo(() => new Set(attended.map((p) => p.player_id)), [attended]);
  const byPlayer = useMemo(() => new Map(participants.map((p) => [p.player_id, p])), [participants]);
  const strengths = useMemo(() => playerStrengths(attended, skillsByPlayer), [attended, skillsByPlayer]);
  const splitCount = teamCountFor(attended.length);
  const editTeam = teams.find((t) => t.id === editId) ?? null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      // Rounds keep their teams: the database refuses to delete one that played.
      setError(msg.includes("game_rounds_team") ? "Команда уже играла в партиях" : msg || "Не удалось сохранить");
    }
    // Refresh either way: after a failure the board shows what the base really has.
    try {
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  /** Next free slot: names, colours and order keep going after deletions. */
  function slot(offset: number) {
    const base = teams.reduce((m, t) => Math.max(m, t.sort_order + 1), teams.length);
    const i = base + offset;
    return { name: nextTeamName(i), color: nextTeamColor(i), sort_order: i };
  }

  function createTeams(memberSets: string[][]) {
    void run(() => teamsService.createMany(gameId, memberSets.map((ids, i) => ({ ...slot(i), member_ids: ids }))));
  }

  function split() {
    const groups = splitPlayers(attended, skillsByPlayer);
    if (groups.length > 0) createTeams(groups);
  }

  function toggle(teamId: string, playerId: string, on: boolean) {
    setError(null);
    onToggleMember(teamId, playerId, on).catch((err: unknown) => {
      setError(err instanceof Error && err.message ? err.message : "Не удалось сохранить");
    });
  }

  const canSend = onSendTeams != null && !busy && !teamsSending && teams.some((t) => t.members.length > 0);

  return (
    // Fills the tab so the action bar sits at the bottom of the screen.
    <div className="flex flex-1 flex-col">
      {splitCount === 0 && (
        <p className="mb-3 text-xs text-muted">Для «Разбить» нужно минимум 4 отмеченных «пришёл»</p>
      )}

      {error && (
        <div className="mb-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">{error}</div>
      )}

      {teams.length === 0 ? (
        <div className="rounded-[20px] bg-surface-secondary px-6 py-8 text-center">
          <p className="text-sm font-medium">Команд пока нет</p>
          <p className="mt-1 text-sm text-muted">
            «Разбить» <Shuffle className="inline size-4 align-[-2px]" aria-hidden /> внизу создаст команды по 6 из
            тех, кто пришёл. Или соберите команду сами.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {teams.map((team) => (
            <TeamCard
              key={team.id}
              team={team}
              byPlayer={byPlayer}
              strengths={strengths}
              busy={busy}
              played={playedTeamIds.has(team.id)}
              onEdit={() => setEditId(team.id)}
              onCopy={() => createTeams([team.members.filter((id) => attendedIds.has(id))])}
              onRemove={() => setTeamToRemove(team)}
            />
          ))}
        </div>
      )}

      <div className="flex-1" />
      {/* Same place as «Напомнить в чат» on the «Игроки» tab. */}
      <ActionBar>
        <Button size="lg" className="flex-1" disabled={!canSend} onClick={() => setSendOpen(true)}>
          <Send />
          {teamsSending ? "Отправляем…" : "Составы в чат"}
        </Button>
        <IconButton
          label="Разбить"
          title="Создать новые команды по 6 из отмеченных «пришёл»"
          size={52}
          disabled={busy || splitCount === 0}
          onClick={() => setSplitAsk(true)}
        >
          <Shuffle />
        </IconButton>
        <IconButton label="Новая команда" size={52} disabled={busy} onClick={() => createTeams([[]])}>
          <Plus />
        </IconButton>
      </ActionBar>

      <TeamMembersSheet
        team={editTeam}
        teams={teams}
        players={attended}
        others={editTeam ? editTeam.members.map((id) => byPlayer.get(id)).filter((p): p is ParticipantWithPlayer => p != null && !canPlay(p.status)) : []}
        onClose={() => setEditId(null)}
        onToggle={(playerId, on) => editTeam && toggle(editTeam.id, playerId, on)}
      />
      <SendTeamsSheet
        isOpen={sendOpen}
        teams={teams}
        playedTeamIds={playedTeamIds}
        attendedIds={attendedIds}
        onClose={() => setSendOpen(false)}
        onNext={(ids) => {
          setSendOpen(false);
          onSendTeams?.(ids);
        }}
      />
      <ConfirmDialog
        isOpen={splitAsk}
        title="Разбить на команды?"
        description={`Создать ${splitCount} ${plural(splitCount, "команду", "команды", "команд")} из ${attended.length} ${plural(attended.length, "игрока", "игроков", "игроков")}? Старые команды останутся.`}
        confirmLabel="Разбить"
        onConfirm={split}
        onClose={() => setSplitAsk(false)}
      />
      <ConfirmDialog
        isOpen={teamToRemove != null}
        title={teamToRemove ? `Удалить ${teamToRemove.name}?` : "Удалить команду?"}
        description="Игроки останутся в игре."
        destructive
        confirmLabel="Удалить"
        onConfirm={() => {
          if (teamToRemove) void run(() => teamsService.remove(teamToRemove.id));
        }}
        onClose={() => setTeamToRemove(null)}
      />
    </div>
  );
}

interface TeamCardProps {
  team: GameTeamWithMembers;
  byPlayer: ReadonlyMap<string, ParticipantWithPlayer>;
  strengths: ReadonlyMap<string, number>;
  busy: boolean;
  /** Played a round: the database keeps it, so there is no «Удалить». */
  played: boolean;
  onEdit: () => void;
  onCopy: () => void;
  onRemove: () => void;
}

function TeamCard({ team, byPlayer, strengths, busy, played, onEdit, onCopy, onRemove }: TeamCardProps) {
  const c = colorOf(team.color);
  const members = team.members.map((id) => byPlayer.get(id)).filter((p): p is ParticipantWithPlayer => p != null);
  const playing = members.filter((p) => canPlay(p.status));
  const total = teamStrength(playing.map((p) => p.player_id), strengths);
  // Average skill per player (1–10, like the rating); the raw sum meant nothing to admins.
  const avg = playing.length > 0 ? total / playing.length / PLAYER_ALL_SKILL_FIELDS.length : 0;
  return (
    <section className="flex min-w-0 flex-col rounded-[20px] bg-surface-secondary">
      <div className="flex items-center justify-between gap-1 py-1 pl-4 pr-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("size-3 shrink-0 rounded-full", c.dot)} />
          <span className="truncate text-base font-semibold">{team.name}</span>
          <span className="text-xs text-muted">{playing.length}</span>
          {total > 0 && (
            <span
              className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted"
              title="Средний навык игрока команды, 1–10"
            >
              сила {formatDecimal(avg)}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton variant="ghost" label={`Игроки команды ${team.name}`} onClick={onEdit}>
            <UserPen />
          </IconButton>
          <IconButton variant="ghost" label={`Копировать ${team.name}`} disabled={busy} onClick={onCopy}>
            <Copy />
          </IconButton>
          {!played && (
            <IconButton variant="ghost" label={`Удалить ${team.name}`} disabled={busy} onClick={onRemove}>
              <X />
            </IconButton>
          )}
        </div>
      </div>
      <div className="flex min-h-12 flex-col gap-1.5 px-2 pb-2">
        {members.length === 0 ? (
          <button type="button" onClick={onEdit} className="px-1 py-3 text-center text-xs text-muted">
            Нет игроков. Нажмите, чтобы добавить.
          </button>
        ) : (
          members.map((m) => {
            const off = !canPlay(m.status);
            return (
              <div
                key={m.player_id}
                className={cn(
                  "flex min-h-9 items-center justify-between gap-2 rounded-xl bg-background px-3",
                  off && "opacity-50",
                )}
              >
                <span className="truncate text-[15px]">{m.player.full_name}</span>
                {off && <span className="shrink-0 text-xs text-muted">не отмечен</span>}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
