/** Link that opens the Telegram bot with the one-time challenge; null when the bot is not configured. */
export function botConfirmLink(
  challenge: string,
  botUsername: string | undefined = import.meta.env.VITE_TELEGRAM_BOT_USERNAME,
): string | null {
  const bot = botUsername?.trim().replace(/^@/, "");
  return bot ? `https://t.me/${bot}?start=me_${challenge}` : null;
}
