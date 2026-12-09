import {
  playerHasSkills,
  playerSkillTotal,
  type ParticipantWithPlayer,
  type SkillValues,
} from "@/types/domain";

export interface TeamAssignment {
  participantId: string;
  teamId: string | null;
}

/** Participant statuses that shouldn't be distributed into teams. */
const NON_PLAYING: ReadonlySet<string> = new Set(["cancelled", "absent", "waitlist"]);

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

interface Bucket {
  teamId: string;
  total: number;
  count: number;
}

/**
 * Distribute a game's participants across the given teams.
 *
 * - Non-playing participants (cancelled/absent) are sent to the bench.
 * - Strength = sum of the player's effective (peer) skills from the map.
 *   Unrated players count as the average strength of the rated players of
 *   this game, so a half-rated game still splits evenly.
 * - Greedy: strongest first, each into the currently weakest team (ties go
 *   to the smaller team); equal strengths are shuffled.
 * - If nobody is rated, the split is purely random (round-robin).
 */
export function computeAutoSplit(
  participants: ParticipantWithPlayer[],
  teamIds: string[],
  /** Effective (peer) skills per player id. Players missing here are unrated. */
  skillsByPlayer?: ReadonlyMap<string, SkillValues>,
): TeamAssignment[] {
  if (teamIds.length === 0) return [];

  const assignments: TeamAssignment[] = [];
  const playing: ParticipantWithPlayer[] = [];

  for (const p of participants) {
    if (NON_PLAYING.has(p.status)) {
      if (p.team_id) assignments.push({ participantId: p.id, teamId: null });
    } else {
      playing.push(p);
    }
  }

  const buckets: Bucket[] = teamIds.map((teamId) => ({ teamId, total: 0, count: 0 }));

  const strength = playerStrengths(playing, skillsByPlayer);

  if (strength.size === 0) {
    // Pure random round-robin.
    shuffle(playing).forEach((p, i) => {
      const bucket = buckets[i % buckets.length];
      bucket.count += 1;
      assignments.push({ participantId: p.id, teamId: bucket.teamId });
    });
    return assignments;
  }

  const ranked = shuffle(playing)
    .map((p) => ({ p, score: strength.get(p.id) ?? 0 }))
    .sort((a, b) => b.score - a.score);

  for (const { p, score } of ranked) {
    const bucket = weakestByTotal(buckets);
    bucket.total += score;
    bucket.count += 1;
    assignments.push({ participantId: p.id, teamId: bucket.teamId });
  }

  return assignments;
}

/**
 * Strength per playing participant id: sum of effective skills; unrated players
 * get the average strength of the rated ones. Empty when nobody is rated.
 * The same numbers drive computeAutoSplit and the strength shown on the board.
 */
export function playerStrengths(
  participants: ParticipantWithPlayer[],
  skillsByPlayer?: ReadonlyMap<string, SkillValues>,
): Map<string, number> {
  const playing = participants.filter((p) => !NON_PLAYING.has(p.status));
  const rated = new Map<string, number>();
  for (const p of playing) {
    const s = skillsByPlayer?.get(p.player_id);
    if (s && playerHasSkills(s)) rated.set(p.id, playerSkillTotal(s));
  }
  if (rated.size === 0) return rated;
  const avg = [...rated.values()].reduce((a, b) => a + b, 0) / rated.size;
  return new Map(playing.map((p) => [p.id, rated.get(p.id) ?? avg]));
}

/** Team strength for display: whole number. */
export function teamStrength(participantIds: string[], strengths: ReadonlyMap<string, number>): number {
  return Math.round(participantIds.reduce((acc, id) => acc + (strengths.get(id) ?? 0), 0));
}

function weakestByTotal(buckets: Bucket[]): Bucket {
  return buckets.reduce((best, b) =>
    b.total < best.total || (b.total === best.total && b.count < best.count)
      ? b
      : best,
  );
}
