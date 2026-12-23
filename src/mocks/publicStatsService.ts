import type * as Real from "../services/publicStatsService";
import { db, sleep } from "./data";
import { groupAvg, historyFor, publicRow, recentFor } from "./derived";
import { mockPlayerRounds } from "./roundsService";

export const publicStatsService: typeof Real.publicStatsService = {
  async getStats() {
    await sleep();
    return {
      players: db.players
        // Like get_public_stats: unconfirmed Telegram newcomers are not listed.
        .filter((p) => p.is_active && !p.pending_review)
        .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"))
        .map(publicRow),
      group_avg: groupAvg(),
    };
  },
  async getPlayer(id) {
    await sleep();
    const p = db.players.find((x) => x.id === id);
    if (!p) return null;
    return { ...publicRow(p), recent: recentFor(p), history: historyFor(p), group_avg: groupAvg(), rounds: mockPlayerRounds(p.id) };
  },
};
