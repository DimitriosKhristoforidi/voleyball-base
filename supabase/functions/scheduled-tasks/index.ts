/**
 * Runs every minute from pg_cron (see docs/TELEGRAM_BOT.md). Does only what is
 * due: redraws outdated pinned reminders, unpins finished or cancelled games,
 * sends the post-game rating invite and the next-day nudge, hands unanswered
 * receipts to the admin. Each game is claimed in the database before sending,
 * so a repeated or parallel call never sends twice; a send that failed for a
 * passing reason (flood limit, Telegram down, network) releases the claim for
 * the next run, a refusal for good (no rights, bot kicked, …) is logged once.
 * Steps run independently: one failing step does not stop the others.
 *
 * Optional CRON_SECRET: when set, the call must carry the header
 * `x-cron-secret` with the same value. Without it anyone may call (harmless:
 * it only does what is due).
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Bot } from "npm:grammy@^1.34.0";
import { createAdminClient, fetchGameForTelegram } from "../_shared/game-data.ts";
import { buildRatingMessage } from "../_shared/telegram-message.ts";
import { buildNudgeMessage } from "../_shared/bot-messages.ts";
import { sendTelegramReminder } from "../_shared/telegram-send.ts";
import { editReminder, reminderContent } from "../_shared/pinned-reminder.ts";
import { botUsername, EXPIRED_TEXT } from "../_shared/receipt-messages.ts";
import { classifyTelegramError, telegramErrorText } from "../_shared/telegram-errors.ts";
import { constantTimeEqual } from "../_shared/secure-compare.ts";

const env = (n: string) => Deno.env.get(n)?.trim() || undefined;

type Admin = ReturnType<typeof createAdminClient>;

/** Retried on the next run (unlike a Telegram refusal for good). */
class RetryLater extends Error {}

function isPermanent(err: unknown): boolean {
  return !(err instanceof RetryLater) && classifyTelegramError(err) === "permanent";
}

Deno.serve(async (req) => {
  const cronSecret = env("CRON_SECRET");
  if (cronSecret && !constantTimeEqual(req.headers.get("x-cron-secret")?.trim() ?? "", cronSecret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const token = env("TELEGRAM_BOT_TOKEN") ?? env("BOT_TOKEN");
  const chatId = env("TELEGRAM_GROUP_CHAT_ID");
  const appUrl = env("PUBLIC_APP_URL");
  if (!token || !chatId) {
    return Response.json({ error: "Set TELEGRAM_BOT_TOKEN, TELEGRAM_GROUP_CHAT_ID" }, { status: 503 });
  }
  const admin = createAdminClient();
  const bot = new Bot(token);
  const done = {
    refreshed: 0, unpinned: 0, invites: 0, nudges: 0, expired: 0, skipped: 0, failed: 0, given_up: 0,
  };
  const errors: string[] = [];

  const step = async (name: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`scheduled-tasks ${name}:`, msg);
      errors.push(`${name}: ${msg}`);
    }
  };
  const rpc = async <T>(fn: string): Promise<T[]> => {
    const { data, error } = await admin.rpc(fn);
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  };
  /** Logs the failure; true when it should be retried on the next run. */
  const failed = (what: string, id: string, err: unknown): boolean => {
    if (isPermanent(err)) {
      console.warn(`scheduled-tasks ${what} ${id}: Telegram refused, not retrying:`, telegramErrorText(err));
      done.given_up++;
      return false;
    }
    console.error(`scheduled-tasks ${what} ${id}:`, telegramErrorText(err));
    done.failed++;
    return true;
  };

  // Pinned reminders: redraw what changed since the last run.
  await step("refresh", async () => {
    const rows = await rpc<{ game_id: string; message_id: number; photo: boolean; with_payment: boolean }>(
      "claim_reminder_refreshes",
    );
    for (const r of rows) {
      try {
        const game = await fetchGameForTelegram(admin, r.game_id);
        if (!game) continue;
        const username = r.with_payment ? await botUsername(bot.api) : null;
        if (r.with_payment && !username && game.status !== "cancelled") {
          // Without the name the «Отправить чек» button would vanish: try next run.
          throw new RetryLater("bot username unknown (getMe failed, TELEGRAM_BOT_USERNAME not set)");
        }
        const content = reminderContent(game, appUrl ?? "", {
          photo: r.photo,
          withPayment: r.with_payment,
          botUsername: username,
        });
        const outcome = await editReminder(bot.api, chatId, Number(r.message_id), r.photo, content);
        if (outcome === "gone") {
          // Deleted in the chat by hand: stop tracking it.
          await admin.from("games").update({ tg_message_id: null, tg_pinned: false })
            .eq("id", r.game_id).eq("tg_message_id", r.message_id);
        } else if (outcome === "switched") {
          // Stored as a photo but it is a text message (or back): remember the real kind.
          await admin.from("games").update({ tg_message_photo: !r.photo, tg_dirty_at: new Date().toISOString() })
            .eq("id", r.game_id).eq("tg_message_id", r.message_id);
        }
        done.refreshed++;
      } catch (err) {
        if (failed("refresh", r.game_id, err)) {
          await admin.from("games").update({ tg_dirty_at: new Date().toISOString() }).eq("id", r.game_id);
        }
      }
    }
  });

  await step("unpin", async () => {
    const rows = await rpc<{ game_id: string; message_id: number }>("claim_reminder_unpins");
    for (const u of rows) {
      try {
        await bot.api.unpinChatMessage(chatId, Number(u.message_id));
        done.unpinned++;
      } catch (err) {
        // Not pinned any more / message gone: nothing to retry.
        if (/not found|not pinned|MESSAGE_ID_INVALID/i.test(telegramErrorText(err))) continue;
        if (failed("unpin", u.game_id, err)) {
          await admin.from("games").update({ tg_pinned: true })
            .eq("id", u.game_id).eq("tg_message_id", u.message_id);
        }
      }
    }
  });

  if (!appUrl) {
    // Invites and nudges are links to the app: wait for PUBLIC_APP_URL, the rest goes on.
    console.warn("scheduled-tasks: PUBLIC_APP_URL is not set, rating invites and nudges skipped");
  } else {
    await step("invite", async () => {
      for (const id of await rpc<string>("claim_rating_invites")) {
        try {
          const game = await fetchGameForTelegram(admin, id);
          if (!game) continue;
          await sendTelegramReminder(bot, chatId, buildRatingMessage(game, appUrl), null);
          done.invites++;
        } catch (err) {
          if (failed("invite", id, err)) {
            await admin.rpc("release_rating_claim", { p_game_id: id, p_kind: "invite" });
          }
        }
      }
    });

    await step("nudge", async () => {
      for (const id of await rpc<string>("claim_rating_nudges")) {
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
          if (failed("nudge", id, err)) {
            await admin.rpc("release_rating_claim", { p_game_id: id, p_kind: "nudge" });
          }
        }
      }
    });
  }

  // Receipts whose question went unanswered for a day go to the admin.
  await step("receipt_expire", async () => {
    const rows = await rpc<{ id: string; telegram_chat_id: number; question_message_id: number | null }>(
      "receipt_expire",
    );
    for (const e of rows) {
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
        console.warn("scheduled-tasks receipt notice", e.id, telegramErrorText(err));
      }
    }
  });

  if (errors.length > 0) {
    return Response.json({ ok: false, errors, ...done }, { status: 500 });
  }
  return Response.json({ ok: true, ...done });
});

/** Attended players of the game who have not submitted ratings, by name. */
async function notRatedYet(admin: Admin, gameId: string) {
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
