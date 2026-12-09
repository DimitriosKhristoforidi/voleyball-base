import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Bot } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import {
  buildRatingMessage,
  buildReminderMessage,
  buildTeamsMessage,
} from "../_shared/telegram-message.ts";
import {
  resolveReminderImageUrl,
  sendTelegramReminder,
} from "../_shared/telegram-send.ts";
import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { bishkekToday, ratingWindow, ratingWindowError } from "../_shared/rating-window.ts";
import { buildDebtsMessage, rsvpKeyboard, splitMessage, type DebtLine } from "../_shared/bot-messages.ts";

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse({ error: "Server misconfigured" }, 500);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const body = await req.json();
    const gameId = body?.game_id as string | undefined;
    const withImage = body?.with_image === true;
    const mode =
      body?.mode === "teams"
        ? "teams"
        : body?.mode === "rating"
          ? "rating"
          : body?.mode === "debts"
            ? "debts"
            : "reminder";
    if (!gameId && mode !== "debts") {
      return jsonResponse({ error: "game_id is required" }, 400);
    }

    const botToken =
      Deno.env.get("TELEGRAM_BOT_TOKEN") ?? Deno.env.get("BOT_TOKEN");
    const chatId = Deno.env.get("TELEGRAM_GROUP_CHAT_ID");
    const publicAppUrl = Deno.env.get("PUBLIC_APP_URL") ?? "";

    if (!botToken || !chatId) {
      return jsonResponse(
        {
          error:
            "Telegram bot is not configured. Set TELEGRAM_BOT_TOKEN and TELEGRAM_GROUP_CHAT_ID secrets.",
        },
        503,
      );
    }

    const admin = createAdminClient();
    const bot = new Bot(botToken);

    if (mode === "debts") {
      const lines = await loadDebts(admin, body?.items);
      if (lines.length === 0) {
        return jsonResponse({ error: "Нет долгов для напоминания" }, 400);
      }
      for (const part of splitMessage(buildDebtsMessage(lines))) {
        await sendTelegramReminder(bot, chatId, part, null);
      }
      return jsonResponse({ ok: true, sent_at: new Date().toISOString(), mode, count: lines.length });
    }

    const game = await fetchGameForTelegram(admin, gameId!);
    if (!game) {
      return jsonResponse({ error: "Game not found" }, 404);
    }

    if (game.status === "cancelled") {
      return jsonResponse({ error: "Cannot send for a cancelled game" }, 400);
    }

    if (mode === "rating") {
      if (!publicAppUrl) {
        return jsonResponse({ error: "Set PUBLIC_APP_URL to send rating links" }, 503);
      }
      const windowError = ratingWindowError(
        ratingWindow(game.game_date, game.status, bishkekToday()),
      );
      if (windowError) {
        return jsonResponse({ error: windowError }, 400);
      }
      if (!game.roster.some((r) => r.status === "attended")) {
        return jsonResponse({ error: "Сначала отметьте, кто пришёл" }, 400);
      }
      await sendTelegramReminder(bot, chatId, buildRatingMessage(game, publicAppUrl), null);
      // The scheduled invite must not repeat a manual one.
      await admin.from("games").update({ rating_invite_sent_at: new Date().toISOString() })
        .eq("id", game.id).is("rating_invite_sent_at", null);
      return jsonResponse({ ok: true, sent_at: new Date().toISOString(), mode });
    }

    if (mode === "teams") {
      if (!game.teams || game.teams.length === 0) {
        return jsonResponse({ error: "Сначала создайте команды" }, 400);
      }
      const teamsText = buildTeamsMessage(game, publicAppUrl);
      await sendTelegramReminder(bot, chatId, teamsText, null);
      return jsonResponse({
        ok: true,
        sent_at: new Date().toISOString(),
        mode,
      });
    }

    const text = buildReminderMessage(game, publicAppUrl, {
      includePaymentLine: withImage,
    });
    const imageUrl = withImage ? await resolveReminderImageUrl(admin) : null;
    await sendTelegramReminder(bot, chatId, text, imageUrl, rsvpKeyboard(game.id, withImage));

    const sentAt = new Date().toISOString();
    const { error: updateError } = await admin
      .from("games")
      .update({ telegram_reminder_sent_at: sentAt })
      .eq("id", game.id);

    if (updateError) throw updateError;

    return jsonResponse({ ok: true, sent_at: sentAt, with_image: withImage });
  } catch (err) {
    console.error("send-game-reminder:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return jsonResponse({ error: message }, 500);
  }
});

/**
 * Debt lines for participant ids from the admin app. Amounts come from the app
 * (same numbers it shows); names, nicks, dates and currency come from the base,
 * already paid and non-positive amounts are skipped.
 */
async function loadDebts(
  admin: ReturnType<typeof createAdminClient>,
  raw: unknown,
): Promise<DebtLine[]> {
  if (!Array.isArray(raw)) return [];
  const amounts = new Map<string, number>();
  for (const it of raw.slice(0, 200)) {
    const id = typeof it?.participant_id === "string" ? it.participant_id : null;
    const amount = Number(it?.amount);
    if (id && Number.isFinite(amount) && amount > 0) amounts.set(id, amount);
  }
  if (amounts.size === 0) return [];
  const { data, error } = await admin
    .from("game_participants")
    .select("id, has_paid, player:players ( full_name, telegram_username ), game:games ( game_date, status, venue:venues ( currency ) )")
    .in("id", [...amounts.keys()]);
  if (error) throw error;
  const lines: DebtLine[] = [];
  for (const row of data ?? []) {
    const player = row.player as unknown as { full_name: string; telegram_username: string | null } | null;
    const game = row.game as unknown as { game_date: string; status: string; venue: { currency: string } | null } | null;
    if (row.has_paid || !player || !game || game.status === "cancelled") continue;
    lines.push({
      full_name: player.full_name,
      telegram_username: player.telegram_username,
      amount: amounts.get(String(row.id))!,
      currency: game.venue?.currency ?? "KGS",
      game_date: game.game_date,
    });
  }
  return lines.sort((a, b) => b.game_date.localeCompare(a.game_date) || a.full_name.localeCompare(b.full_name, "ru"));
}
