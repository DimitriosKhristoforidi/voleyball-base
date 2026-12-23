import type { GameStatus, RatingWindow } from "@/types/domain";
import { daysBetween } from "./dayMath";
import { nowTimeInBishkek, todayInBishkek } from "./date";

/**
 * The game has begun (Bishkek time): «Оценить» before the first serve only confuses.
 * A game without a time counts as begun on its day.
 */
export function gameHasStarted(
  game: { game_date: string; start_time: string | null },
  now: Date = new Date(),
): boolean {
  const today = todayInBishkek(now);
  if (game.game_date !== today) return game.game_date < today;
  return game.start_time == null || nowTimeInBishkek(now) >= game.start_time.slice(0, 5);
}

/** Rating is open from game day to game day + 2. Mirrors public.rating_window(). */
export function ratingWindow(game: { game_date: string; status: GameStatus }, todayIso: string): RatingWindow {
  if (game.status === "cancelled") return "cancelled";
  const d = daysBetween(game.game_date, todayIso);
  if (d < 0) return "not_yet";
  if (d > 2) return "closed";
  return "open";
}
