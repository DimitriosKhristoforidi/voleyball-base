/**
 * Rating window for the bot. Mirrors public.rating_window() and
 * src/lib/ratingWindow.ts: open from game day to game day + 2 (Asia/Bishkek).
 */
export type RatingWindow = "open" | "not_yet" | "closed" | "cancelled";

/** Today's date (YYYY-MM-DD) in the group's time zone. */
export function bishkekToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bishkek" }).format(now);
}

export function ratingWindow(gameDate: string, status: string, today: string): RatingWindow {
  if (status === "cancelled") return "cancelled";
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${gameDate}T00:00:00Z`)) / 86_400_000,
  );
  if (days < 0) return "not_yet";
  if (days > 2) return "closed";
  return "open";
}

/** Why an invite can't be sent now, or null when it can. */
export function ratingWindowError(w: RatingWindow): string | null {
  if (w === "not_yet") return "Оценку можно позвать в день игры";
  if (w === "closed") return "Оценка этой игры уже закрыта";
  if (w === "cancelled") return "Игра отменена";
  return null;
}
