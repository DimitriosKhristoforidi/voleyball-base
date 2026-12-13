// How to treat a failed Telegram call: retry on the next run or give up.

export type TelegramErrorKind = "transient" | "permanent";

/** Telegram's error description (grammY GrammyError.description) or the message. */
export function telegramErrorText(err: unknown): string {
  if (err && typeof err === "object" && "description" in err && typeof err.description === "string") {
    return err.description;
  }
  return err instanceof Error ? err.message : String(err);
}

function errorCode(err: unknown): number | null {
  if (err && typeof err === "object" && "error_code" in err && typeof err.error_code === "number") {
    return err.error_code;
  }
  return null;
}

/**
 * "permanent": Telegram refused for good (no rights, bot kicked, chat not found,
 * message can't be edited, …): retrying every minute would only spam the log.
 * "transient": flood limit (429), Telegram 5xx, network trouble, a wrong token
 * (401/404 — fixed in the settings, then everything should go again) and any
 * error that did not come from Telegram at all (e.g. the database).
 */
export function classifyTelegramError(err: unknown): TelegramErrorKind {
  const code = errorCode(err);
  if (code == null) {
    // grammY HttpError (network) or a non-Telegram error.
    return "transient";
  }
  if (code === 429 || code >= 500 || code === 401 || code === 404) return "transient";
  // 400 Bad Request, 403 Forbidden (bot kicked / blocked / no rights).
  return "permanent";
}

/** The message is a photo while we edit text, or the other way round. */
export function editKindMismatch(err: unknown): "no_text" | "no_caption" | null {
  const text = telegramErrorText(err);
  if (/there is no text in the message to edit/i.test(text)) return "no_text";
  if (/there is no caption in the message to edit/i.test(text)) return "no_caption";
  return null;
}
