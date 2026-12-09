import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Bot, webhookCallback } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import { buildReminderMessage } from "../_shared/telegram-message.ts";
import {
  buildPromotedMessage,
  parseRsvpData,
  rsvpAnswer,
  rsvpKeyboard,
  type RsvpResult,
} from "../_shared/bot-messages.ts";
import { CAPTION_LIMIT } from "../_shared/telegram-send.ts";

function trimEnv(name: string): string | undefined {
  const v = Deno.env.get(name)?.trim();
  return v || undefined;
}

/** TELEGRAM_BOT_TOKEN (our docs) or BOT_TOKEN (Supabase grammY example). */
function getBotToken(): string | undefined {
  return trimEnv("TELEGRAM_BOT_TOKEN") ?? trimEnv("BOT_TOKEN");
}

/** Optional random secret for webhook (recommended). Not the bot token. */
function getFunctionSecret(): string | undefined {
  return trimEnv("FUNCTION_SECRET") ?? trimEnv("WEBHOOK_SECRET");
}

const token = getBotToken();
const functionSecret = getFunctionSecret();

if (!token) {
  console.error(
    "telegram-bot: set TELEGRAM_BOT_TOKEN or BOT_TOKEN in Edge Function secrets",
  );
}

const bot = new Bot(token ?? "missing-token");

bot.catch((err) => {
  console.error("telegram-bot handler error:", err);
});

async function replyChatId(ctx: {
  chat?: { id?: number; type?: string };
  reply: (text: string) => Promise<unknown>;
}) {
  const id = ctx.chat?.id;
  if (id == null) {
    await ctx.reply("Не удалось определить chat id.");
    return;
  }
  const where =
    ctx.chat?.type === "private"
      ? "личного чата"
      : "этого чата (группы/канала)";
  await ctx.reply(
    `Chat ID (${where}):\n${id}\n\nСкопируйте число в Supabase Secret TELEGRAM_GROUP_CHAT_ID.`,
  );
}

bot.command("start", async (ctx) => {
  await ctx.reply(
    [
      "Привет! Я бот группы по волейболу.",
      "",
      "Команды:",
      "/chatid — показать ID этого чата (для TELEGRAM_GROUP_CHAT_ID в Supabase)",
      "",
      "В группе используйте /chatid@имя_бота, если бот не отвечает.",
    ].join("\n"),
  );
});

bot.command("chatid", replyChatId);
bot.hears(/^\/chatid(@\w+)?\s*$/i, replyChatId);

// «Иду / Не иду» under a reminder: record the answer, refresh the list in that message.
bot.on("callback_query:data", async (ctx) => {
  const rsvp = parseRsvpData(ctx.callbackQuery.data);
  if (!rsvp) {
    await ctx.answerCallbackQuery();
    return;
  }
  const username = ctx.from.username ?? null;
  const fullName = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ").trim();
  let admin: ReturnType<typeof createAdminClient>;
  let result: RsvpResult;
  try {
    admin = createAdminClient();
    const { data, error } = await admin.rpc("telegram_rsvp", {
      p_game_id: rsvp.gameId,
      p_user_id: ctx.from.id,
      p_username: username ?? "",
      p_full_name: fullName,
      p_going: rsvp.going,
    });
    if (error) throw error;
    result = data as RsvpResult;
  } catch (err) {
    // Always answer, or the button keeps spinning on the phone.
    console.error("telegram_rsvp:", err);
    await ctx.answerCallbackQuery({ text: "Не получилось, попробуй ещё раз", show_alert: true });
    return;
  }
  const changed = result.result === "joined" || result.result === "waitlist" || result.result === "left";
  await ctx.answerCallbackQuery({ text: rsvpAnswer(result), show_alert: !changed });
  if (!changed) return;

  try {
    const game = await fetchGameForTelegram(admin, rsvp.gameId);
    const message = ctx.callbackQuery.message;
    if (game && message) {
      const appUrl = trimEnv("PUBLIC_APP_URL") ?? "";
      const opts = { includePaymentLine: rsvp.withPayment };
      const reply_markup = rsvpKeyboard(game.id, rsvp.withPayment);
      try {
        if ("photo" in message && message.photo) {
          // Photo caption: full list if it fits, otherwise counts + link.
          let caption = buildReminderMessage(game, appUrl, opts);
          if (caption.length > CAPTION_LIMIT) {
            caption = buildReminderMessage(game, appUrl, { ...opts, compact: true }).slice(0, CAPTION_LIMIT);
          }
          await ctx.editMessageCaption({ caption, reply_markup });
        } else {
          await ctx.editMessageText(buildReminderMessage(game, appUrl, opts), {
            reply_markup,
            link_preview_options: { is_disabled: true },
          });
        }
      } catch (err) {
        // "message is not modified" and similar: the answer is saved, the list can lag.
        console.warn("telegram-bot: edit reminder failed", err);
      }
    }
    if (game && result.promoted_name) {
      await ctx.reply(buildPromotedMessage(result.promoted_name, result.promoted_username ?? null, game.game_date));
    }
  } catch (err) {
    console.error("telegram-bot: after rsvp", err);
  }
});

const handleUpdate = webhookCallback(bot, "std/http");

let botInitialized = false;
async function ensureBotInit() {
  if (!botInitialized && token) {
    await bot.init();
    botInitialized = true;
  }
}

function isWebhookAuthorized(req: Request): boolean {
  const headerSecret = req.headers
    .get("X-Telegram-Bot-Api-Secret-Token")
    ?.trim();
  if (functionSecret && headerSecret === functionSecret) {
    return true;
  }

  const querySecret = new URL(req.url).searchParams.get("secret")?.trim();
  if (!querySecret) return false;

  if (functionSecret && querySecret === functionSecret) return true;
  if (token && querySecret === token) return true;

  return false;
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({
        ok: !!token,
        bot_token_set: !!token,
        function_secret_set: !!functionSecret,
        hint: functionSecret
          ? "Register webhook with secret_token header (see TELEGRAM_BOT.md)"
          : "Register webhook with ?secret=<BOT_TOKEN> URL-encoded, or set FUNCTION_SECRET",
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  if (!token) {
    return new Response("bot token not configured", { status: 503 });
  }

  if (!isWebhookAuthorized(req)) {
    console.warn(
      "telegram-bot: webhook auth failed (check FUNCTION_SECRET vs setWebhook URL)",
    );
    return new Response("unauthorized", { status: 401 });
  }

  try {
    await ensureBotInit();
    const res = await handleUpdate(req);
    console.log("telegram-bot: update handled", res.status);
    return res;
  } catch (err) {
    console.error("telegram-bot webhook:", err);
    return new Response("ok", { status: 200 });
  }
});
