/* Rating log: shape raw rows (Supabase nested select or mock) into screens' data. */
import {
  PLAYER_ALL_SKILL_FIELDS,
  type RatingLogEntry,
  type RatingLogGame,
  type RatingLogSubmission,
  type SkillScores,
} from "@/types/domain";

const DELETED = "Удалённый игрок";

export type RawRating = SkillScores & { ratee_id: string; ratee: { full_name: string } | null };

export interface RawSubmission {
  id: string;
  rater_id: string;
  created_at: string;
  rater: { full_name: string } | null;
  player_ratings: RawRating[];
}

export interface RawGameSubmission {
  game_id: string;
  game: { game_date: string; start_time: string | null; venue: { name: string } | null } | null;
}

/** Mean of the 11 skill scores, rounded to one decimal. */
export function scoreAvg(s: SkillScores): number {
  const sum = PLAYER_ALL_SKILL_FIELDS.reduce((acc, f) => acc + s[f], 0);
  return Math.round((sum / PLAYER_ALL_SKILL_FIELDS.length) * 10) / 10;
}

/** Submissions oldest first; each one's rated players by name. */
export function toLogSubmissions(rows: RawSubmission[]): RatingLogSubmission[] {
  return [...rows]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r) => ({
      id: r.id,
      rater_id: r.rater_id,
      rater_name: r.rater?.full_name ?? DELETED,
      created_at: r.created_at,
      entries: r.player_ratings
        .map(({ ratee, ...rest }): RatingLogEntry => {
          const scores = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, rest[f]])) as SkillScores;
          return { ...scores, ratee_id: rest.ratee_id, ratee_name: ratee?.full_name ?? DELETED, avg: scoreAvg(scores) };
        })
        .sort((a, b) => a.ratee_name.localeCompare(b.ratee_name, "ru")),
    }));
}

/** One row per game that has submissions, newest game first. */
export function toLogGames(rows: RawGameSubmission[]): RatingLogGame[] {
  const byGame = new Map<string, RatingLogGame>();
  for (const r of rows) {
    if (!r.game) continue;
    const g = byGame.get(r.game_id);
    if (g) g.raters += 1;
    else
      byGame.set(r.game_id, {
        game_id: r.game_id,
        game_date: r.game.game_date,
        start_time: r.game.start_time,
        venue_name: r.game.venue?.name ?? null,
        raters: 1,
      });
  }
  return [...byGame.values()].sort(
    (a, b) => b.game_date.localeCompare(a.game_date) || (b.start_time ?? "").localeCompare(a.start_time ?? ""),
  );
}
