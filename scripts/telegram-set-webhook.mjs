#!/usr/bin/env node
/**
 * Register Telegram webhook for Supabase telegram-bot function.
 *
 * Usage:
 *   TELEGRAM_BOT_TOKEN=xxx SUPABASE_PROJECT_REF=abcd FUNCTION_SECRET=my-secret node scripts/telegram-set-webhook.mjs
 *
 * FUNCTION_SECRET is optional but recommended (the same value as the function
 * secret in Supabase). Without it the bot token goes into the webhook URL.
 */
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const functionSecret = process.env.FUNCTION_SECRET?.trim();
const projectRef = process.env.SUPABASE_PROJECT_REF?.trim();

const missing = [
  !token && "TELEGRAM_BOT_TOKEN (токен бота от @BotFather)",
  !projectRef && "SUPABASE_PROJECT_REF (id проекта Supabase, например bjyqdsyxjfjpknzjsvdp)",
].filter(Boolean);
if (missing.length > 0) {
  console.error(`Не заданы переменные окружения:\n  ${missing.join("\n  ")}`);
  process.exit(1);
}
if (!/^[a-z0-9]+$/.test(projectRef)) {
  console.error(`SUPABASE_PROJECT_REF выглядит неверно: «${projectRef}». Нужен id проекта из адреса https://<id>.supabase.co`);
  process.exit(1);
}

if (functionSecret && !/^[A-Za-z0-9_-]{1,256}$/.test(functionSecret)) {
  console.error("FUNCTION_SECRET: Telegram принимает только латиницу, цифры, «_» и «-» (до 256 символов)");
  process.exit(1);
}

const baseUrl = `https://${projectRef}.supabase.co/functions/v1/telegram-bot`;
const webhookUrl = functionSecret
  ? baseUrl
  : `${baseUrl}?secret=${encodeURIComponent(token)}`;

const params = new URLSearchParams({
  url: webhookUrl,
  // «Иду / Не иду» buttons arrive as callback_query.
  allowed_updates: JSON.stringify(["message", "callback_query"]),
});
if (functionSecret) {
  params.set("secret_token", functionSecret);
}

const setUrl = `https://api.telegram.org/bot${token}/setWebhook?${params}`;

console.log("Calling setWebhook...");
const res = await fetch(setUrl);
const data = await res.json();
console.log(JSON.stringify(data, null, 2));

if (!data.ok) {
  process.exit(1);
}

console.log("\nVerify with getWebhookInfo:");
console.log(`https://api.telegram.org/bot${token}/getWebhookInfo`);
