import type * as Real from "../services/telegramService";
import { db, sleep } from "./data";

export type SendReminderResult = Real.SendReminderResult;

export const telegramService: typeof Real.telegramService = {
  async sendGameReminder(gameId) {
    await sleep(400);
    const sent_at = new Date().toISOString();
    const g = db.games.find((x) => x.id === gameId);
    if (g) {
      g.telegram_reminder_sent_at = sent_at;
      g.tg_message_id = Date.now();
      g.tg_pinned = true;
    }
    return { ok: true, sent_at, pinned: true };
  },
  async sendGameTeams() {
    await sleep(400);
    return { ok: true, sent_at: new Date().toISOString() };
  },
  async sendRatingInvite() {
    await sleep(400);
    return { ok: true, sent_at: new Date().toISOString() };
  },
  async sendDebts() {
    await sleep(400);
    return { ok: true, sent_at: new Date().toISOString() };
  },
  async sendChange() {
    await sleep(400);
    return { ok: true, sent_at: new Date().toISOString() };
  },
};
