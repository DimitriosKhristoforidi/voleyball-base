/**
 * Runs every 10 minutes from pg_cron (see docs/TELEGRAM_BOT.md). Sends only what
 * is due: the post-game rating invite and the next-morning nudge. Each game is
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
  const done = { invites: 0, nudges: 0, skipped: 0, failed: 0 };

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
