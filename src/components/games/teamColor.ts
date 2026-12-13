/** Tailwind classes for a team colour (`game_teams.color`). */
// `pad`: the scoreboard half under big white digits, dark enough for contrast.
const TEAM_COLOR: Record<string, { dot: string; accent: string; pad: string }> = {
  blue: { dot: "bg-blue-500", accent: "before:bg-blue-500", pad: "bg-blue-600" },
  red: { dot: "bg-red-500", accent: "before:bg-red-500", pad: "bg-red-600" },
  emerald: { dot: "bg-emerald-500", accent: "before:bg-emerald-500", pad: "bg-emerald-700" },
  amber: { dot: "bg-amber-500", accent: "before:bg-amber-500", pad: "bg-amber-700" },
  violet: { dot: "bg-violet-500", accent: "before:bg-violet-500", pad: "bg-violet-600" },
  rose: { dot: "bg-rose-500", accent: "before:bg-rose-500", pad: "bg-rose-600" },
  cyan: { dot: "bg-cyan-500", accent: "before:bg-cyan-500", pad: "bg-cyan-700" },
  orange: { dot: "bg-orange-500", accent: "before:bg-orange-500", pad: "bg-orange-700" },
};

export function colorOf(color: string) {
  return TEAM_COLOR[color] ?? TEAM_COLOR.blue;
}
