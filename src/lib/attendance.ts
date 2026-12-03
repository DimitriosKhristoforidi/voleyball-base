import type { GameStatus } from "@/types/domain";
import { daysBetween } from "./dayMath";

const WINDOW = 90;
const RECENT = 12;

/**
 * Attendance over non-cancelled games dated today or earlier.
 * Denominator is every such game (not only the ones a player was invited to).
 * Mirrors public.public_player_stats() / get_public_player() in SQL.
 */
export function attendanceStats(
  games: { id: string; game_date: string; status: GameStatus }[],
  attendedIds: ReadonlySet<string>,
  todayIso: string,
): {
  attended_90: number;
  games_90: number;
  games_total: number;
  recent: { game_date: string; attended: boolean }[];
} {
  const past = games
    .filter((g) => g.status !== "cancelled" && g.game_date <= todayIso)
    .sort((a, b) => b.game_date.localeCompare(a.game_date));
  const inWindow = past.filter((g) => daysBetween(g.game_date, todayIso) <= WINDOW);
  return {
    attended_90: inWindow.filter((g) => attendedIds.has(g.id)).length,
    games_90: inWindow.length,
    games_total: past.filter((g) => attendedIds.has(g.id)).length,
    recent: past.slice(0, RECENT).map((g) => ({ game_date: g.game_date, attended: attendedIds.has(g.id) })),
  };
}
