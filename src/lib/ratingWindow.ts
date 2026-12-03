import type { GameStatus, RatingWindow } from "@/types/domain";
import { daysBetween } from "./dayMath";

/** Rating is open from game day to game day + 2. Mirrors public.rating_window(). */
export function ratingWindow(game: { game_date: string; status: GameStatus }, todayIso: string): RatingWindow {
  if (game.status === "cancelled") return "cancelled";
  const d = daysBetween(game.game_date, todayIso);
  if (d < 0) return "not_yet";
  if (d > 2) return "closed";
  return "open";
}
