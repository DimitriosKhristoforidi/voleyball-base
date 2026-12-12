/** Tailwind classes for a team colour (`game_teams.color`). */
const TEAM_COLOR: Record<string, { dot: string; accent: string }> = {
  blue: { dot: "bg-blue-500", accent: "before:bg-blue-500" },
  red: { dot: "bg-red-500", accent: "before:bg-red-500" },
  emerald: { dot: "bg-emerald-500", accent: "before:bg-emerald-500" },
  amber: { dot: "bg-amber-500", accent: "before:bg-amber-500" },
  violet: { dot: "bg-violet-500", accent: "before:bg-violet-500" },
  rose: { dot: "bg-rose-500", accent: "before:bg-rose-500" },
  cyan: { dot: "bg-cyan-500", accent: "before:bg-cyan-500" },
  orange: { dot: "bg-orange-500", accent: "before:bg-orange-500" },
};

export function colorOf(color: string) {
  return TEAM_COLOR[color] ?? TEAM_COLOR.blue;
}
