import {
  playerHasSkills,
  playerSkillTotal,
  type ParticipantWithPlayer,
  type SkillValues,
} from "@/types/domain";

/** Teams are made only from players marked «пришёл» (owner's rule). */
export function canPlay(status: string): boolean {
  return status === "attended";
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Teams of six, at least two; fewer than four players can't be split. */
export function teamCountFor(players: number): number {
  return players < 4 ? 0 : Math.max(2, Math.floor(players / 6));
}

/**
 * Split the players marked «пришёл» into `teamCountFor(n)` teams of player ids.
 *
 * - Sizes differ by at most one: each pick goes to a team with the fewest
 *   players, and among those to the weakest one.
 * - Strongest first; unrated players count as the average of the rated ones
 *   (`playerStrengths`). Equal strengths are shuffled; nobody rated → random.
 */
export function splitPlayers(
  participants: ParticipantWithPlayer[],
  skillsByPlayer?: ReadonlyMap<string, SkillValues>,
): string[][] {
  const playing = participants.filter((p) => canPlay(p.status));
  const k = teamCountFor(playing.length);
  if (k === 0) return [];
  const strength = playerStrengths(playing, skillsByPlayer);
  const teams = Array.from({ length: k }, () => ({ ids: [] as string[], total: 0 }));
  const ranked = shuffle(playing)
    .map((p) => ({ id: p.player_id, score: strength.get(p.player_id) ?? 0 }))
    .sort((a, b) => b.score - a.score);
  for (const { id, score } of ranked) {
    const fewest = Math.min(...teams.map((t) => t.ids.length));
    const team = teams
      .filter((t) => t.ids.length === fewest)
      .reduce((best, t) => (t.total < best.total ? t : best));
    team.ids.push(id);
    team.total += score;
  }
  return teams.map((t) => t.ids);
}

/**
 * Strength per player id (players marked «пришёл»): sum of effective skills;
 * unrated players get the average strength of the rated ones. Empty when
 * nobody is rated. The same numbers drive splitPlayers and the board.
 */
export function playerStrengths(
  participants: ParticipantWithPlayer[],
  skillsByPlayer?: ReadonlyMap<string, SkillValues>,
): Map<string, number> {
  const playing = participants.filter((p) => canPlay(p.status));
  const rated = new Map<string, number>();
  for (const p of playing) {
    const s = skillsByPlayer?.get(p.player_id);
    if (s && playerHasSkills(s)) rated.set(p.player_id, playerSkillTotal(s));
  }
  if (rated.size === 0) return rated;
  const avg = [...rated.values()].reduce((a, b) => a + b, 0) / rated.size;
  return new Map(playing.map((p) => [p.player_id, rated.get(p.player_id) ?? avg]));
}

/** Team strength for display: whole number. */
export function teamStrength(playerIds: string[], strengths: ReadonlyMap<string, number>): number {
  return Math.round(playerIds.reduce((acc, id) => acc + (strengths.get(id) ?? 0), 0));
}

