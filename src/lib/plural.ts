/** Russian plural form: plural(3, "игрок", "игрока", "игроков") → "игрока". */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = Math.abs(n) % 10;
  const m100 = Math.abs(n) % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** "3 игрока", "5 игроков", "1 игрок". */
export function playersCount(n: number): string {
  return `${n} ${plural(n, "игрок", "игрока", "игроков")}`;
}
