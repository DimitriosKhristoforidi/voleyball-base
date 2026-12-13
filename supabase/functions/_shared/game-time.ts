/**
 * When a game ends, as public.game_end_at() in SQL: start + (end - start),
 * past midnight when end <= start, 2 hours when there is no end time.
 * No start time: the end of the game day. Asia/Bishkek is UTC+6 all year.
 */
export function gameEndAt(gameDate: string, startTime: string | null, endTime: string | null): Date {
  const minutes = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const dayStart = Date.parse(`${gameDate}T00:00:00+06:00`);
  if (!startTime) return new Date(dayStart + 24 * 60 * 60_000);
  const start = minutes(startTime);
  let duration = 120;
  if (endTime) {
    const end = minutes(endTime);
    duration = end > start ? end - start : end - start + 24 * 60;
  }
  return new Date(dayStart + (start + duration) * 60_000);
}

export function gameHasEnded(
  game: { game_date: string; start_time: string | null; end_time: string | null },
  now: Date = new Date(),
): boolean {
  return gameEndAt(game.game_date, game.start_time, game.end_time).getTime() <= now.getTime();
}
