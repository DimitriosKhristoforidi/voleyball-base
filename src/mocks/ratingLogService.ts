import type * as Real from "../services/ratingLogService";
import { toLogGames, toLogSubmissions } from "@/lib/ratingLog";
import { PLAYER_ALL_SKILL_FIELDS, type RatingAccessRow, type SkillScores } from "@/types/domain";
import { db, sleep } from "./data";

/** Mock user ("demo@local") is the owner; two more admin accounts to toggle. */
const access: RatingAccessRow[] = [
  { user_id: "mock-user", email: "demo@local", can_view: true, is_owner: true },
  { user_id: "admin-2", email: "kolya@local", can_view: true, is_owner: false },
  { user_id: "admin-3", email: "sasha@local", can_view: false, is_owner: false },
];

const name = (id: string) => db.players.find((p) => p.id === id) ?? null;

export const ratingLogService: typeof Real.ratingLogService = {
  async getAccess() {
    await sleep();
    const me = access[0];
    return { can_view: me.can_view, is_owner: me.is_owner };
  },

  async listGames() {
    await sleep();
    return toLogGames(
      db.submissions.map((s) => {
        const g = db.games.find((x) => x.id === s.game_id);
        const venue = g && db.venues.find((v) => v.id === g.venue_id);
        return {
          game_id: s.game_id,
          game: g ? { game_date: g.game_date, start_time: g.start_time, venue: venue ? { name: venue.name } : null } : null,
        };
      }),
    );
  },

  async getGameLog(gameId) {
    await sleep();
    return toLogSubmissions(
      db.submissions
        .filter((s) => s.game_id === gameId)
        .map((s) => ({
          id: s.id,
          rater_id: s.rater_id,
          created_at: s.created_at,
          rater: name(s.rater_id),
          player_ratings: db.ratings
            .filter((r) => r.submission_id === s.id)
            .map((r) => ({
              ...(Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, r[f]])) as SkillScores),
              ratee_id: r.ratee_id,
              ratee: name(r.ratee_id),
            })),
        })),
    );
  },

  async listAccess() {
    await sleep();
    return access.map((a) => ({ ...a }));
  },

  async setAccess(userId, canView) {
    await sleep();
    const row = access.find((a) => a.user_id === userId);
    if (!row) return;
    if (row.is_owner && !canView) throw new Error("owner_locked");
    row.can_view = canView;
  },
};
