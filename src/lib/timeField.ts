/** Helpers for the custom time picker. Values are "HH:MM" strings. */

export const QUICK_TIMES: readonly string[] = [
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
  "20:30",
  "21:00",
  "21:30",
];

export const GRID_MINUTES: string[] = ["00", "15", "30", "45"];

/** "20:00:00" / "20:00" → "20:00"; anything invalid → "". */
export function normalizeTime(raw: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(raw ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** The 15-minute grid plus the value's own minute when it is off-grid. */
export function minuteOptions(value: string): string[] {
  const mm = normalizeTime(value).slice(3);
  if (!mm || GRID_MINUTES.includes(mm)) return GRID_MINUTES;
  return [...GRID_MINUTES, mm].sort();
}

export function hourOptions(): string[] {
  return Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
}
