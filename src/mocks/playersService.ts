import { mockRounds } from "./roundsService";
import type * as Real from "../services/playersService";
import type { Player } from "@/types/domain";
import { db, sleep, uid } from "./data";
import { effectiveFor } from "./derived";

export const playersService: typeof Real.playersService = {
  async listEffectiveSkills() {
    await sleep();
    return db.players.map(effectiveFor);
  },
  async list(options) {
    await sleep();
    const term = options?.search?.trim().toLowerCase();
    return db.players
      .filter((p) => !options?.onlyActive || p.is_active)
      .filter(
        (p) =>
          !term ||
          p.full_name.toLowerCase().includes(term) ||
          (p.telegram_username ?? "").toLowerCase().includes(term),
      )
      .sort(
        (a, b) =>
          Number(b.is_active) - Number(a.is_active) ||
          a.full_name.localeCompare(b.full_name, "ru"),
      );
  },
  async getById(id) {
    await sleep();
    return db.players.find((p) => p.id === id) ?? null;
  },
  async create(payload) {
    await sleep();
    const now = new Date().toISOString();
    const p = {
      id: uid("p"),
      is_active: true,
      notes: null,
      phone: null,
      positions: [],
      telegram_url: null,
      telegram_username: null,
      telegram_user_id: null,
      pending_review: false,
      created_at: now,
      updated_at: now,
      ...payload,
    } as Player;
    db.players.push(p);
    return p;
  },
  async update(id, payload) {
    await sleep();
    const p = db.players.find((x) => x.id === id)!;
    Object.assign(p, payload);
    return p;
  },
  async setActive(id, isActive) {
    return playersService.update(id, { is_active: isActive });
  },
  async remove(id) {
    await sleep();
    db.players = db.players.filter((p) => p.id !== id);
  },
  async markReviewed(id) {
    return playersService.update(id, { pending_review: false });
  },
  async merge(fromId, intoId) {
    await sleep();
    const src = db.players.find((p) => p.id === fromId)!;
    const into = db.players.find((p) => p.id === intoId)!;
    db.participants = db.participants.filter(
      (x) => !(x.player_id === fromId && db.participants.some((y) => y.game_id === x.game_id && y.player_id === intoId)),
    );
    for (const x of db.participants) if (x.player_id === fromId) x.player_id = intoId;
    // Teams: one row per team, like the real merge.
    db.teamMembers = db.teamMembers.filter(
      (m) => !(m.player_id === fromId && db.teamMembers.some((k) => k.team_id === m.team_id && k.player_id === intoId)),
    );
    for (const m of db.teamMembers) if (m.player_id === fromId) m.player_id = intoId;
    for (const r of mockRounds) for (const rp of r.players) if (rp.player_id === fromId) rp.player_id = intoId;
    // A game both rated: the kept player's submission stays; no self-ratings.
    const dupSubs = db.submissions.filter(
      (s) => s.rater_id === fromId && db.submissions.some((k) => k.game_id === s.game_id && k.rater_id === intoId),
    );
    const dupIds = new Set(dupSubs.map((s) => s.id));
    db.submissions = db.submissions.filter((s) => !dupIds.has(s.id));
    db.ratings = db.ratings.filter((r) => !dupIds.has(r.submission_id));
    for (const r of db.ratings) if (r.ratee_id === fromId) r.ratee_id = intoId;
    for (const s of db.submissions) if (s.rater_id === fromId) s.rater_id = intoId;
    const raterOf = new Map(db.submissions.map((s) => [s.id, s.rater_id]));
    db.ratings = db.ratings.filter((r) => raterOf.get(r.submission_id) !== r.ratee_id);
    into.telegram_user_id ??= src.telegram_user_id;
    into.telegram_username ||= src.telegram_username;
    into.pending_review = false;
    into.is_active = true;
    db.players = db.players.filter((p) => p.id !== fromId);
  },
};
