/**
 * Runs every minute from pg_cron (see docs/TELEGRAM_BOT.md). Does only what is
 * due: redraws outdated pinned reminders, unpins finished or cancelled games,
 * sends the post-game rating invite and the next-morning nudge. Each game is
 * claimed in the database before sending, so a repeated or parallel call never
 * sends twice; a failed send releases the claim for the next run. Safe to call
 * by anyone, so no secret is needed.
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Bot } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import { buildRatingMessage } from "../_shared/telegram-message.ts";
import { buildNudgeMessage } from "../_shared/bot-messages.ts";
import { sendTelegramReminder } from "../_shared/telegram-send.ts";
import { editReminder, reminderContent } from "../_shared/pinned-reminder.ts";
import { botUsername, EXPIRED_TEXT } from "../_shared/receipt-messages.ts";

const env = (n: string) => Deno.env.get(n)?.trim() || undefined;

Deno.serve(async () => {
  const token = env("TELEGRAM_BOT_TOKEN") ?? env("BOT_TOKEN");
  const chatId = env("TELEGRAM_GROUP_CHAT_ID");
  const appUrl = env("PUBLIC_APP_URL");
  if (!token || !chatId || !appUrl) {
    return Response.json({ error: "Set TELEGRAM_BOT_TOKEN, TELEGRAM_GROUP_CHAT_ID, PUBLIC_APP_URL" }, { status: 503 });
  }
  const admin = createAdminClient();
  const bot = new Bot(token);
  const done = { refreshed: 0, unpinned: 0, invites: 0, nudges: 0, expired: 0, skipped: 0, failed: 0 };

  // Pinned reminders: redraw what changed since the last run.
  const { data: refresh, error: rErr } = await admin.rpc("claim_reminder_refreshes");
  if (rErr) return Response.json({ error: rErr.message }, { status: 500 });
  for (const r of (refresh ?? []) as { game_id: string; message_id: number; photo: boolean; with_payment: boolean }[]) {
    try {
      const game = await fetchGameForTelegram(admin, r.game_id);
      if (!game) continue;
      const content = reminderContent(game, appUrl, {
        photo: r.photo,
        withPayment: r.with_payment,
        botUsername: r.with_payment ? await botUsername(bot.api) : null,
      });
      const outcome = await editReminder(bot.api, chatId, Number(r.message_id), r.photo, content);
      if (outcome === "gone") {
        // Deleted in the chat by hand: stop tracking it.
        await admin.from("games").update({ tg_message_id: null, tg_pinned: false })
          .eq("id", r.game_id).eq("tg_message_id", r.message_id);
      }
      done.refreshed++;
    } catch (err) {
      console.error("scheduled-tasks refresh", r.game_id, err);
      done.failed++;
      await admin.from("games").update({ tg_dirty_at: new Date().toISOString() }).eq("id", r.game_id);
    }
  }

  const { data: unpins, error: uErr } = await admin.rpc("claim_reminder_unpins");
  if (uErr) return Response.json({ error: uErr.message }, { status: 500 });
  for (const u of (unpins ?? []) as { game_id: string; message_id: number }[]) {
    try {
      await bot.api.unpinChatMessage(chatId, Number(u.message_id));
      done.unpinned++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("scheduled-tasks unpin", u.game_id, msg);
      // Not pinned any more / message gone: nothing to retry. Otherwise next run.
      if (!/not found|not pinned|MESSAGE_ID_INVALID/i.test(msg)) {
        done.failed++;
        await admin.from("games").update({ tg_pinned: true })
          .eq("id", u.game_id).eq("tg_message_id", u.message_id);
      }
    }
  }

  const { data: invites, error: iErr } = await admin.rpc("claim_rating_invites");
  if (iErr) return Response.json({ error: iErr.message }, { status: 500 });
  for (const id of (invites ?? []) as string[]) {
    try {
      const game = await fetchGameForTelegram(admin, id);
      if (!game) continue;
      await sendTelegramReminder(bot, chatId, buildRatingMessage(game, appUrl), null);
      done.invites++;
    } catch (err) {
      console.error("scheduled-tasks invite", id, err);
      done.failed++;
      await admin.rpc("release_rating_claim", { p_game_id: id, p_kind: "invite" });
    }
  }

  const { data: nudges, error: nErr } = await admin.rpc("claim_rating_nudges");
  if (nErr) return Response.json({ error: nErr.message }, { status: 500 });
  for (const id of (nudges ?? []) as string[]) {
    try {
      const missing = await notRatedYet(admin, id);
      const game = await fetchGameForTelegram(admin, id);
      if (!game || missing.length === 0) {
        done.skipped++;
        continue;
      }
      await sendTelegramReminder(bot, chatId, buildNudgeMessage(game, missing, appUrl), null);
      done.nudges++;
    } catch (err) {
      console.error("scheduled-tasks nudge", id, err);
      done.failed++;
      await admin.rpc("release_rating_claim", { p_game_id: id, p_kind: "nudge" });
    }
  }

  // Receipts whose question went unanswered for a day go to the admin.
  const { data: expired, error: eErr } = await admin.rpc("receipt_expire");
  if (eErr) {
    console.error("scheduled-tasks receipt_expire", eErr.message);
    done.failed++;
  }
  for (const e of (expired ?? []) as { id: string; telegram_chat_id: number; question_message_id: number | null }[]) {
    done.expired++;
    try {
      if (e.question_message_id) {
        await bot.api.editMessageReplyMarkup(e.telegram_chat_id, Number(e.question_message_id), {
          reply_markup: { inline_keyboard: [] },
        }).catch(() => undefined);
      }
      await bot.api.sendMessage(e.telegram_chat_id, EXPIRED_TEXT);
    } catch (err) {
      // The receipt is already with the admin; a lost notice is not retried.
      console.warn("scheduled-tasks receipt notice", e.id, err instanceof Error ? err.message : err);
    }
  }

  return Response.json({ ok: true, ...done });
});

/** Attended players of the game who have not submitted ratings, by name. */
async function notRatedYet(admin: ReturnType<typeof createAdminClient>, gameId: string) {
  const [{ data: attended, error: aErr }, { data: rated, error: rErr }] = await Promise.all([
    admin.from("game_participants")
      .select("player_id, player:players ( full_name, telegram_username )")
      .eq("game_id", gameId).eq("status", "attended"),
    admin.from("rating_submissions").select("rater_id").eq("game_id", gameId),
  ]);
  if (aErr) throw aErr;
  if (rErr) throw rErr;
  const done = new Set((rated ?? []).map((r) => String(r.rater_id)));
  return (attended ?? [])
    .filter((p) => !done.has(String(p.player_id)))
    .map((p) => p.player as unknown as { full_name: string; telegram_username: string | null })
    .filter(Boolean)
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
}
