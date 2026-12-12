import { supabase } from "@/lib/supabase";

export interface SendReminderResult {
  ok: boolean;
  sent_at: string;
  /** Reminder only: false when the bot could not pin it (no admin rights). */
  pinned?: boolean;
}

export const telegramService = {
  /** Send day-before style reminder to the configured Telegram group. */
  async sendGameReminder(
    gameId: string,
    withImage: boolean,
  ): Promise<SendReminderResult> {
    const { data, error } = await supabase.functions.invoke("send-game-reminder", {
      body: { game_id: gameId, with_image: withImage },
    });

    if (error) {
      throw new Error(error.message || "Не удалось отправить напоминание");
    }

    const payload = data as { error?: string; ok?: boolean; sent_at?: string; pinned?: boolean };
    if (payload?.error) {
      throw new Error(payload.error);
    }
    if (!payload?.ok || !payload.sent_at) {
      throw new Error("Неожиданный ответ сервера");
    }

    return { ok: true, sent_at: payload.sent_at, pinned: payload.pinned !== false };
  },

  /** Send the current team line-ups to the configured Telegram group. */
  /** Sends the chosen teams (all teams when `teamIds` is left out). */
  async sendGameTeams(gameId: string, teamIds?: string[]): Promise<SendReminderResult> {
    const { data, error } = await supabase.functions.invoke("send-game-reminder", {
      body: { game_id: gameId, mode: "teams", team_ids: teamIds },
    });

    if (error) {
      throw new Error(error.message || "Не удалось отправить составы");
    }

    const payload = data as { error?: string; ok?: boolean; sent_at?: string };
    if (payload?.error) {
      throw new Error(payload.error);
    }
    if (!payload?.ok || !payload.sent_at) {
      throw new Error("Неожиданный ответ сервера");
    }

    return { ok: true, sent_at: payload.sent_at };
  },

  /** Post-game rating invite with links to the rate page and stats. */
  async sendRatingInvite(gameId: string): Promise<SendReminderResult> {
    const { data, error } = await supabase.functions.invoke("send-game-reminder", {
      body: { game_id: gameId, mode: "rating" },
    });
    if (error) {
      throw new Error(error.message || "Не удалось отправить ссылку на оценку");
    }
    const payload = data as { error?: string; ok?: boolean; sent_at?: string };
    if (payload?.error) throw new Error(payload.error);
    if (!payload?.ok || !payload.sent_at) throw new Error("Неожиданный ответ сервера");
    return { ok: true, sent_at: payload.sent_at };
  },

  /** Debts reminder: @nick — amount (date) for each item, to the group chat. */
  async sendDebts(
    items: { participant_id: string; amount: number }[],
  ): Promise<SendReminderResult> {
    const { data, error } = await supabase.functions.invoke("send-game-reminder", {
      body: { mode: "debts", items },
    });
    if (error) {
      throw new Error(error.message || "Не удалось отправить напоминание об оплате");
    }
    const payload = data as { error?: string; ok?: boolean; sent_at?: string };
    if (payload?.error) throw new Error(payload.error);
    if (!payload?.ok || !payload.sent_at) throw new Error("Неожиданный ответ сервера");
    return { ok: true, sent_at: payload.sent_at };
  },

  /** Reply to the pinned reminder: what changed in date, time or place (or cancelled). */
  async sendChange(
    gameId: string,
    before: { game_date: string; start_time: string | null; end_time: string | null; venue_id: string | null; status: string },
  ): Promise<SendReminderResult> {
    const { data, error } = await supabase.functions.invoke("send-game-reminder", {
      body: { game_id: gameId, mode: "change", before },
    });
    if (error) throw new Error(error.message || "Не удалось отправить изменения");
    const payload = data as { error?: string; ok?: boolean; sent_at?: string };
    if (payload?.error) throw new Error(payload.error);
    if (!payload?.ok || !payload.sent_at) throw new Error("Неожиданный ответ сервера");
    return { ok: true, sent_at: payload.sent_at };
  },
};
