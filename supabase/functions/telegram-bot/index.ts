import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Bot, webhookCallback } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import {
  buildPromotedMessage,
  parseRsvpData,
  rsvpAnswer,
  type RsvpResult,
} from "../_shared/bot-messages.ts";
import { editReminder, reminderContent } from "../_shared/pinned-reminder.ts";
import {
  botUsername,
  NOT_A_RECEIPT_TEXT,
  parseReceiptCallback,
  REVIEW_TEXT,
  START_PAY_TEXT,
} from "../_shared/receipt-messages.ts";
import { handleReceipt, handleReceiptChoice, type ReceiptDeps, type ReceiptRow } from "../_shared/receipt-flow.ts";
import { loadPlayerDebts } from "../_shared/receipt-debts.ts";
import { downloadTelegramFile, pickReceiptFile, type ReceiptFile } from "../_shared/telegram-file.ts";
import { ocrSpace } from "../_shared/ocr.ts";
import { bishkekToday } from "../_shared/rating-window.ts";
import type { Api } from "npm:grammy@^1.34.0";
import { constantTimeEqual } from "../_shared/secure-compare.ts";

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
    `Chat ID (${where}):\n${id}`,
  );
}

bot.command("start", async (ctx) => {
  // Private chat (also «Отправить чек» → /start pay): explain how to send a receipt.
  if (ctx.chat.type === "private" && (ctx.match === "pay" || ctx.match === "")) {
    await ctx.reply(START_PAY_TEXT);
    if (ctx.match === "pay") return;
  }
  await ctx.reply(
    [
      "Привет! Я бот группы по волейболу.",
      "",
      "Команды:",
      "/chatid — показать ID этого чата",
      "",
      "В группе используйте /chatid@имя_бота, если бот не отвечает.",
    ].join("\n"),
  );
});

bot.command("chatid", replyChatId);

// «Бот закрепил сообщение» is noise in the chat: remove our own pin notices.
bot.on("message:pinned_message", async (ctx) => {
  if (ctx.from?.id !== ctx.me.id) return;
  await ctx.deleteMessage().catch((err) => console.warn("telegram-bot: delete pin notice", err));
});
bot.hears(/^\/chatid(@\w+)?\s*$/i, replyChatId);

// Receipts: only in a private chat with the bot, never in the group.
function receiptDeps(api: Api, chatId: number): ReceiptDeps & { loadReceipt(id: string): Promise<ReceiptRow | null> } {
  const admin = createAdminClient();
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return {
    findPlayer: async (userId, username) =>
      (await rpc("receipt_player", { p_user_id: userId, p_username: username ?? "" })) as string | null,
    save: async (r) => {
      const rows = (await rpc("receipt_save", {
        p_chat_id: r.chat_id,
        p_message_id: r.message_id,
        p_user_id: r.user_id,
        p_player_id: r.player_id,
        p_file_id: r.file.file_id,
        p_file_unique_id: r.file.file_unique_id,
        p_mime: r.file.mime,
      })) as { id: string; created: boolean; duplicate: boolean }[];
      return rows[0];
    },
    update: async (id, p) => {
      await rpc("receipt_update", {
        p_id: id,
        p_status: p.status ?? null,
        p_reason: p.reason ?? null,
        p_ocr_text: p.ocr_text ?? null,
        p_amounts: p.amounts ?? null,
        p_amount_shown: p.amount_shown ?? null,
        p_options: p.options ?? null,
        p_question_message_id: p.question_message_id ?? null,
      });
    },
    apply: async (id, items, status, amount) =>
      (await rpc("receipt_apply", { p_id: id, p_items: items, p_status: status, p_amount: amount })) === true,
    debts: (playerId) => loadPlayerDebts(admin, playerId, bishkekToday()),
    readText: async (file: ReceiptFile) => {
      if (file.size != null && file.size > 1_000_000) return { error: "файл больше 1 МБ" };
      try {
        const { bytes } = await downloadTelegramFile(token!, api, file.file_id);
        return await ocrSpace(bytes, file.mime, trimEnv("OCR_SPACE_API_KEY"));
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
    },
    reply: async (text, keyboard) => {
      const m = await api.sendMessage(chatId, text, keyboard ? { reply_markup: keyboard } : {});
      return { message_id: m.message_id };
    },
    editQuestion: async (messageId, text) => {
      await api.editMessageText(chatId, messageId, text, { reply_markup: { inline_keyboard: [] } })
        .catch((err) => console.warn("receipt: edit question", err));
    },
    loadReceipt: async (id) => {
      const { data, error } = await admin
        .from("payment_receipts")
        .select("id, status, telegram_user_id, player_id, options, question_message_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        ...data,
        telegram_user_id: data.telegram_user_id == null ? null : Number(data.telegram_user_id),
        question_message_id: data.question_message_id == null ? null : Number(data.question_message_id),
      } as ReceiptRow;
    },
  };
}

/** OCR can take seconds: answer Telegram at once, finish in the background. */
function inBackground(work: Promise<unknown>): Promise<void> | void {
  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(work);
    return;
  }
  return work.then(() => {});
}

bot.on(["message:photo", "message:document"], async (ctx) => {
  if (ctx.chat.type !== "private") return;
  const file = pickReceiptFile(ctx.message);
  if (!file) {
    await ctx.reply(NOT_A_RECEIPT_TEXT);
    return;
  }
  await ctx.api.sendChatAction(ctx.chat.id, "typing").catch(() => {});
  const deps = receiptDeps(ctx.api, ctx.chat.id);
  const work = handleReceipt(deps, {
    chat_id: ctx.chat.id,
    message_id: ctx.message.message_id,
    from_id: ctx.from.id,
    username: ctx.from.username ?? null,
    file,
  }).catch(async (err) => {
    console.error("receipt:", err);
    await deps.reply(REVIEW_TEXT).catch(() => {});
  });
  await inBackground(work);
});

// Anything else in a private chat (text, sticker, voice, video, …): only receipts here.
// Commands (/start, /chatid) are answered above; an unknown command stays silent.
bot.on("message", async (ctx) => {
  if (ctx.chat.type !== "private" || ctx.message.text?.startsWith("/")) return;
  await ctx.reply(NOT_A_RECEIPT_TEXT);
});

// «За что оплата?» buttons under a receipt question.
bot.callbackQuery(/^rc:/, async (ctx) => {
  const parsed = parseReceiptCallback(ctx.callbackQuery.data);
  const chatId = ctx.callbackQuery.message?.chat.id;
  const messageId = ctx.callbackQuery.message?.message_id;
  if (!parsed || chatId == null || messageId == null) {
    await ctx.answerCallbackQuery();
    return;
  }
  try {
    const toast = await handleReceiptChoice(receiptDeps(ctx.api, chatId), {
      ...parsed,
      from_id: ctx.from.id,
      message_id: messageId,
    });
    await ctx.answerCallbackQuery({ text: toast });
  } catch (err) {
    console.error("receipt choice:", err);
    await ctx.answerCallbackQuery({ text: "Не получилось, попробуй ещё раз", show_alert: true });
  }
});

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
      const photo = "photo" in message && !!message.photo;
      const content = reminderContent(game, trimEnv("PUBLIC_APP_URL") ?? "", {
        photo,
        withPayment: rsvp.withPayment,
        botUsername: ctx.me.username ?? await botUsername(ctx.api),
      });
      try {
        await editReminder(ctx.api, message.chat.id, message.message_id, photo, content);
      } catch (err) {
        // The answer is saved; scheduled-tasks redraws the message within a minute.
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

/**
 * Accepted: FUNCTION_SECRET (or WEBHOOK_SECRET) in the
 * X-Telegram-Bot-Api-Secret-Token header or in ?secret=, and — for the old
 * setup still live on prod (webhook URL with ?secret=<bot token>) — the bot
 * token in ?secret=. The token in the URL ends up in request logs: re-register
 * the webhook with scripts/telegram-set-webhook.mjs, then drop the token branch.
 */
function isWebhookAuthorized(req: Request): boolean {
  const headerSecret = req.headers.get("X-Telegram-Bot-Api-Secret-Token")?.trim();
  const querySecret = new URL(req.url).searchParams.get("secret")?.trim();
  if (functionSecret) {
    if (headerSecret && constantTimeEqual(headerSecret, functionSecret)) return true;
    if (querySecret && constantTimeEqual(querySecret, functionSecret)) return true;
  }
  if (token && querySecret && constantTimeEqual(querySecret, token)) {
    console.warn(
      "telegram-bot: webhook uses the bot token in the URL; re-register it with FUNCTION_SECRET",
    );
    return true;
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    // Health check only: says nothing about how the webhook is protected.
    return new Response(JSON.stringify({ ok: !!token }), {
      headers: { "Content-Type": "application/json" },
    });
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
