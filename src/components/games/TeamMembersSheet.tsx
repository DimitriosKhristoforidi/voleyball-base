import { Check } from "lucide-react";
import { AppModal } from "@/components/ui";
import { cn } from "@/lib/utils";
import { colorOf } from "./teamColor";
import type { GameTeamWithMembers, ParticipantWithPlayer } from "@/types/domain";

interface TeamMembersSheetProps {
  team: GameTeamWithMembers | null;
  /** All teams of the game: shows where else a player already is. */
  teams: GameTeamWithMembers[];
  /** Players marked «пришёл». */
  players: ParticipantWithPlayer[];
  /** Members no longer marked «пришёл»: shown dimmed so they can be taken out. */
  others?: ParticipantWithPlayer[];
  onClose: () => void;
  onToggle: (playerId: string, on: boolean) => void;
}

/** Tap a player to put them in the team or take them out. */
export function TeamMembersSheet({ team, teams, players, others = [], onClose, onToggle }: TeamMembersSheetProps) {
  const members = new Set(team?.members ?? []);
  return (
    <AppModal
      isOpen={team != null}
      onOpenChange={(open) => !open && onClose()}
      title={team ? `Игроки: ${team.name}` : "Игроки"}
      size="sm"
    >
      {players.length === 0 && others.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Отметьте на вкладке «Игроки», кто пришёл</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {[...players, ...others].map((p) => {
            const on = members.has(p.player_id);
            const off = others.includes(p);
            const elsewhere = teams.filter((t) => t.id !== team?.id && t.members.includes(p.player_id));
            return (
              <button
                key={p.player_id}
                type="button"
                aria-pressed={on}
                onClick={() => onToggle(p.player_id, !on)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors active:scale-[0.99]",
                  on ? "bg-accent-soft text-accent-soft-foreground" : "bg-surface-secondary",
                  off && "opacity-60",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px]",
                    on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-background",
                  )}
                >
                  {on && <Check className="size-4" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{p.player.full_name}</span>
                {off && <span className="shrink-0 text-xs text-muted">не отмечен</span>}
                {elsewhere.map((t) => (
                  <span
                    key={t.id}
                    aria-hidden
                    title={`Ещё в ${t.name}`}
                    className={cn("size-2.5 shrink-0 rounded-full", colorOf(t.color).dot)}
                  />
                ))}
              </button>
            );
          })}
        </div>
      )}
    </AppModal>
  );
}
