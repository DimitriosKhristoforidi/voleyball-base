import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { Bot } from "npm:grammy@^1.34.0";
import type { InlineKeyboard } from "./bot-messages.ts";

export const CAPTION_LIMIT = 1024;

const CAPTION_MAX = 1024;

/** Public Storage URL of an object (bucket and every path segment encoded). */
export function publicStorageUrl(supabaseUrl: string, bucket: string, path: string): string {
  const base = supabaseUrl.replace(/\/$/, "");
  const encodedPath = path.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
}

/**
 * The payment QR of the admin who sends the reminder (table admin_payment_qr),
 * or null when they have not added one.
 */
export async function resolveAdminQrUrl(
  admin: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data, error } = await admin
    .from("admin_payment_qr")
    .select("bucket, path")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  if (!data || !supabaseUrl) return null;
  const row = data as { bucket: string; path: string };
  return publicStorageUrl(supabaseUrl, row.bucket, row.path);
}

export async function sendTelegramReminder(
  bot: Bot,
  chatId: string,
  text: string,
  imageUrl: string | null,
  replyMarkup?: InlineKeyboard,
): Promise<void> {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  if (!imageUrl) {
    await bot.api.sendMessage(chatId, text, {
      link_preview_options: { is_disabled: true },
      ...markup,
    });
    return;
  }

  if (text.length <= CAPTION_MAX) {
    await bot.api.sendPhoto(chatId, imageUrl, { caption: text, ...markup });
    return;
  }

  // Long list: photo with a short caption, then the full text with the buttons.
  const headline = text.split("\n").slice(0, 2).join("\n").slice(0, CAPTION_MAX);
  await bot.api.sendPhoto(chatId, imageUrl, { caption: headline });
  await bot.api.sendMessage(chatId, text, {
    link_preview_options: { is_disabled: true },
    ...markup,
  });
}
