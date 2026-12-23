// Lightweight date helpers. Database stores `game_date` as ISO date (YYYY-MM-DD)
// and times as HH:MM:SS strings. We keep everything as plain strings to avoid
// timezone surprises on a personal admin app.

const DAYS_RU = [
  "Воскресенье",
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
];

const MONTHS_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

/** Format a YYYY-MM-DD date to e.g. "Суббота, 15 марта 2026". */
export function formatDateRu(isoDate: string | null | undefined): string {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return `${DAYS_RU[date.getDay()]}, ${d} ${MONTHS_RU[m - 1]} ${y}`;
}

/** Short variant: "15 марта". */
export function formatDateShortRu(isoDate: string | null | undefined): string {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d} ${MONTHS_RU[m - 1]}`;
}

/** Strip seconds from a HH:MM:SS time string. */
export function formatTime(time: string | null | undefined): string {
  if (!time) return "";
  return time.slice(0, 5);
}

/** Format start–end time range. */
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const s = formatTime(start);
  const e = formatTime(end);
  if (!s) return "";
  if (e) return `${s} – ${e}`;
  return s;
}

/** Time range, or «время уточняется» for a game without a time yet. */
export function formatTimeOrTbd(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  return formatTimeRange(start, end) || "время уточняется";
}

/** YYYY-MM-DD for tomorrow in the given IANA timezone (default Bishkek). */
export function tomorrowISO(timeZone = "Asia/Bishkek"): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return tomorrow.toLocaleDateString("en-CA", { timeZone });
}

/** True when game_date is tomorrow in the given timezone. */
export function isGameTomorrow(
  gameDate: string,
  timeZone = "Asia/Bishkek",
): boolean {
  return gameDate === tomorrowISO(timeZone);
}

/**
 * Compute the duration in minutes between two HH:MM[:SS] strings.
 * Returns null if either time is missing or the values are unparseable.
 * If end is earlier than start, returns null (we don't assume overnight games).
 */
export function diffTimeMinutes(
  start: string | null | undefined,
  end: string | null | undefined,
): number | null {
  const s = parseTimeMinutes(start);
  const e = parseTimeMinutes(end);
  if (s == null || e == null) return null;
  const diff = e - s;
  return diff > 0 ? diff : null;
}

function parseTimeMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const [hStr, mStr] = time.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/** Format a minute count as "Хч Yмин" / "X ч" / "Y мин". */
export function formatMinutesRu(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes - h * 60;
  if (h > 0 && m > 0) return `${h} ч ${m} мин`;
  if (h > 0) return `${h} ч`;
  return `${m} мин`;
}

const DAYS_SHORT_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

/** "Чт, 4 декабря" — compact heading for a game date. */
export function formatDateHeadingRu(isoDate: string | null | undefined): string {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const weekday = DAYS_SHORT_RU[new Date(y, m - 1, d).getDay()];
  return `${weekday}, ${d} ${MONTHS_RU[m - 1]}`;
}

/** Today's date (YYYY-MM-DD) in the group's time zone, as the SQL side uses. */
export function todayInBishkek(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" });
}

/** The time now in Bishkek, "HH:MM". */
export function nowTimeInBishkek(now: Date = new Date()): string {
  return now.toLocaleTimeString("en-GB", { timeZone: "Asia/Bishkek", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

/** A moment (ISO timestamp) in Bishkek time: "13 декабря, 10:30". */
export function formatDateTimeRu(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Asia/Bishkek" });
  const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });
  return `${date}, ${time}`;
}
