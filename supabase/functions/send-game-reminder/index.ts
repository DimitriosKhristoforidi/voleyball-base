import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Bot } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import {
  buildRatingMessage,
  buildTeamsMessage,
  formatTimeRange,
} from "../_shared/telegram-message.ts";
import {
  resolveAdminQrUrl,
  sendTelegramReminder,
} from "../_shared/telegram-send.ts";
import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { bishkekToday, ratingWindow, ratingWindowError } from "../_shared/rating-window.ts";
import {
  buildChangeMessage,
  buildDebtsMessage,
  splitMessage,
  type DebtLine,
  type GameFacts,
} from "../_shared/bot-messages.ts";
import { reminderContent } from "../_shared/pinned-reminder.ts";
import { botUsername, payButtonRow } from "../_shared/receipt-messages.ts";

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
            : body?.mode === "change"
              ? "change"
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
      const parts = splitMessage(buildDebtsMessage(lines));
      const username = await botUsername(bot.api);
      for (const [i, part] of parts.entries()) {
        // The last part carries «Отправить чек»: it opens a private chat with the bot.
        const markup = i === parts.length - 1 && username ? { inline_keyboard: [payButtonRow(username)] } : undefined;
        await sendTelegramReminder(bot, chatId, part, null, markup);
      }
      return jsonResponse({ ok: true, sent_at: new Date().toISOString(), mode, count: lines.length });
    }

    const game = await fetchGameForTelegram(admin, gameId!);
    if (!game) {
      return jsonResponse({ error: "Game not found" }, 404);
    }

    if (mode === "change") {
      const before = await parseBefore(admin, body?.before);
      if (!before) return jsonResponse({ error: "Некорректные прежние значения" }, 400);
      const text = buildChangeMessage(gameFacts(game), before);
      if (!text) return jsonResponse({ error: "Дата, время и место не менялись" }, 400);
      const { data: row } = await admin.from("games").select("tg_message_id").eq("id", game.id).single();
      const replyTo = row?.tg_message_id ? Number(row.tg_message_id) : null;
      await bot.api.sendMessage(chatId, text, {
        link_preview_options: { is_disabled: true },
        ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      });
      return jsonResponse({ ok: true, sent_at: new Date().toISOString(), mode });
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
      const teamIds = Array.isArray(body?.team_ids)
        ? (body.team_ids as unknown[]).filter((id): id is string => typeof id === "string")
        : undefined;
      if (teamIds && teamIds.length > 0 && !game.teams.some((t) => teamIds.includes(t.id))) {
        return jsonResponse({ error: "Команды не найдены" }, 400);
      }
      const teamsText = buildTeamsMessage(game, publicAppUrl, teamIds);
      await sendTelegramReminder(bot, chatId, teamsText, null);
      return jsonResponse({
        ok: true,
        sent_at: new Date().toISOString(),
        mode,
      });
    }

    // One message per game: send the new one, delete the old one, pin the new one.
    const { data: prev, error: prevError } = await admin
      .from("games").select("tg_message_id").eq("id", game.id).single();
    if (prevError) throw prevError;
    // «С QR»: the QR of the admin who sends it.
    const imageUrl = withImage ? await resolveAdminQrUrl(admin, user.id) : null;
    if (withImage && !imageUrl) {
      return jsonResponse({ error: "Сначала добавьте свой QR-код: меню → «Мой QR-код»" }, 400);
    }
    const photo = imageUrl != null;
    const content = reminderContent(game, publicAppUrl, {
      photo,
      withPayment: withImage,
      botUsername: withImage ? await botUsername(bot.api) : null,
    });
    const sent = imageUrl != null
      ? await bot.api.sendPhoto(chatId, imageUrl, { caption: content.text, reply_markup: content.keyboard })
      : await bot.api.sendMessage(chatId, content.text, {
          reply_markup: content.keyboard,
          link_preview_options: { is_disabled: true },
        });

    const sentAt = new Date().toISOString();
    const { error: updateError } = await admin
      .from("games")
      .update({
        telegram_reminder_sent_at: sentAt,
        tg_message_id: sent.message_id,
        tg_message_photo: photo,
        tg_with_payment: withImage,
        tg_pinned: false,
        tg_dirty_at: null,
      })
      .eq("id", game.id);
    if (updateError) throw updateError;

    const oldId = prev?.tg_message_id ? Number(prev.tg_message_id) : null;
    if (oldId && oldId !== sent.message_id) {
      // Unpin first: if the delete fails (bots may delete their own messages
      // only for 48 h unless admin), the old one must not stay pinned.
      await bot.api.unpinChatMessage(chatId, oldId).catch(() => {});
      await bot.api.deleteMessage(chatId, oldId).catch((err) =>
        console.warn("send-game-reminder: delete old reminder", err)
      );
    }

    let pinError: string | null = null;
    try {
      await bot.api.pinChatMessage(chatId, sent.message_id, { disable_notification: true });
      await admin.from("games").update({ tg_pinned: true }).eq("id", game.id);
    } catch (err) {
      pinError = err instanceof Error ? err.message : String(err);
      console.warn("send-game-reminder: pin", pinError);
    }

    return jsonResponse({
      ok: true,
      sent_at: sentAt,
      with_image: withImage,
      pinned: pinError == null,
      pin_error: pinError,
    });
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

function gameFacts(game: {
  game_date: string;
  start_time: string | null;
  end_time: string | null;
  status: string;
  venue: { name: string } | null;
}): GameFacts {
  return {
    game_date: game.game_date,
    time: formatTimeRange(game.start_time, game.end_time),
    venue: game.venue?.name ?? null,
    cancelled: game.status === "cancelled",
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Old date/time/venue sent by the admin app; only well-formed values, venue name from the base. */
async function parseBefore(
  admin: ReturnType<typeof createAdminClient>,
  raw: unknown,
): Promise<GameFacts | null> {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const date = typeof b.game_date === "string" && DATE_RE.test(b.game_date) ? b.game_date : null;
  const start = b.start_time == null ? null : typeof b.start_time === "string" && TIME_RE.test(b.start_time) ? b.start_time : undefined;
  const end = b.end_time == null ? null : typeof b.end_time === "string" && TIME_RE.test(b.end_time) ? b.end_time : undefined;
  const venueId = b.venue_id == null ? null : typeof b.venue_id === "string" && UUID_RE.test(b.venue_id) ? b.venue_id : undefined;
  if (!date || start === undefined || end === undefined || venueId === undefined) return null;
  let venue: string | null = null;
  if (venueId) {
    const { data } = await admin.from("venues").select("name").eq("id", venueId).maybeSingle();
    venue = data?.name ?? null;
  }
  return { game_date: date, time: formatTimeRange(start, end), venue, cancelled: b.status === "cancelled" };
}
