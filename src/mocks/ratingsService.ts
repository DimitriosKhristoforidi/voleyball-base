import type * as Real from "../services/ratingsService";
import { RatingError } from "../services/ratingErrors";
import { todayInBishkek } from "@/lib/date";
import { ratingWindow } from "@/lib/ratingWindow";
import { prefillScore } from "@/lib/skills";
import { PLAYER_ALL_SKILL_FIELDS, type RatingSession, type SkillScores } from "@/types/domain";
import { db, sleep, uid } from "./data";
import { effectiveFor } from "./derived";

export { RatingError };

const attended = (gameId: string, playerId: string) =>
  db.participants.some((p) => p.game_id === gameId && p.player_id === playerId && p.status === "attended");

export const ratingsService: typeof Real.ratingsService = {
  async getSession(gameId) {
    await sleep();
    const g = db.games.find((x) => x.id === gameId);
    if (!g) return null;
    const venue = db.venues.find((v) => v.id === g.venue_id);
    const players = db.participants
      .filter((p) => p.game_id === gameId && p.status === "attended")
      .map((p) => db.players.find((x) => x.id === p.player_id)!)
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"))
      .map((p) => {
        const e = effectiveFor(p);
        const eff = e.skills;
        return {
          id: p.id,
          full_name: p.full_name,
          has_skills: e.source === "peers",
          already_rated: db.submissions.some((s) => s.game_id === gameId && s.rater_id === p.id),
          skills: Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, prefillScore(eff[f])])) as SkillScores,
        };
      });
    const session: RatingSession = {
      game: {
        id: g.id,
        game_date: g.game_date,
        start_time: g.start_time,
        end_time: g.end_time,
        status: g.status,
        venue_name: venue?.name ?? null,
      },
      window: ratingWindow(g, todayInBishkek()),
      players,
    };
    return session;
  },

  async submit(gameId, secret, ratings) {
    await sleep(300);
    const raterId = secret.startsWith("mock-") ? secret.slice(5) : "";
    if (!db.players.some((p) => p.id === raterId)) throw new RatingError("invalid_identity");
    const g = db.games.find((x) => x.id === gameId);
    if (!g || ratingWindow(g, todayInBishkek()) !== "open") throw new RatingError("rating_closed");
    if (!attended(gameId, raterId)) throw new RatingError("not_attended");
    const seen = new Set<string>();
    for (const r of ratings) {
      if (seen.has(r.ratee_id)) throw new RatingError("invalid_rating");
      seen.add(r.ratee_id);
      if (r.ratee_id === raterId) throw new RatingError("self_rating");
      if (!attended(gameId, r.ratee_id)) throw new RatingError("not_attended");
      for (const f of PLAYER_ALL_SKILL_FIELDS) {
        if (!Number.isInteger(r[f]) || r[f] < 1 || r[f] > 10) throw new RatingError("invalid_rating");
      }
    }
    if (db.submissions.some((s) => s.game_id === gameId && s.rater_id === raterId)) {
      throw new RatingError("already_rated");
    }
    const id = uid("rs");
    db.submissions.push({ id, game_id: gameId, rater_id: raterId, created_at: new Date().toISOString() });
    for (const r of ratings) {
      const { ratee_id, ...skills } = r;
      db.ratings.push({ submission_id: id, game_id: gameId, ratee_id, ...skills });
    }
  },
};
