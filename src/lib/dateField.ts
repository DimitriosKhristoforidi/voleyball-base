/** Helpers for the custom date picker. Values are "YYYY-MM-DD" strings. */

const MONTHS_NOM = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];
export const MONTHS_GEN = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];
const DAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
export const WEEKDAYS_MON_FIRST = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function toIso(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function fromIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** 6 weeks × 7 days, Monday first, including spill-over days. */
export function monthGrid(year: number, month0: number): { iso: string; inMonth: boolean }[] {
  const first = new Date(year, month0, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(year, month0, 1 - offset + i);
    return { iso: toIso(d), inMonth: d.getMonth() === month0 };
  });
}

export function shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number } {
  const d = new Date(year, month0 + delta, 1);
  return { year: d.getFullYear(), month0: d.getMonth() };
}

export function monthTitle(year: number, month0: number): string {
  return `${MONTHS_NOM[month0]} ${year}`;
}

/** Next `count` days from today: «Сегодня», «Завтра», then «Пт 4». */
export function stripDays(todayIso: string, count = 14): { iso: string; label: string }[] {
  const today = fromIso(todayIso) ?? new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const label = i === 0 ? "Сегодня" : i === 1 ? "Завтра" : `${DAYS_SHORT[d.getDay()]} ${d.getDate()}`;
    return { iso: toIso(d), label };
  });
}
