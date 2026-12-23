/** Wins per team over the finished rounds of one evening, most wins first. */
export interface TeamWins {
  team_id: string;
  wins: number;
}

type Round = { status: string; team_a_id: string; team_b_id: string; score_a: number | null; score_b: number | null };

export function roundWins(rounds: Round[]): TeamWins[] {
  const wins = new Map<string, number>();
  for (const r of rounds) {
    if (r.status !== "finished" || r.score_a == null || r.score_b == null) continue;
    for (const id of [r.team_a_id, r.team_b_id]) if (!wins.has(id)) wins.set(id, 0);
    if (r.score_a === r.score_b) continue;
    const winner = r.score_a > r.score_b ? r.team_a_id : r.team_b_id;
    wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }
  return [...wins.entries()].map(([team_id, w]) => ({ team_id, wins: w })).sort((a, b) => b.wins - a.wins);
}

/** «Синие 3 · Жёлтые 2», or null with fewer than two finished rounds (one score says it all). */
export function roundWinsLine(rounds: Round[], name: (teamId: string) => string): string | null {
  const finished = rounds.filter((r) => r.status === "finished").length;
  if (finished < 2) return null;
  return roundWins(rounds)
    .map((t) => `${name(t.team_id)} ${t.wins}`)
    .join(" · ");
}
