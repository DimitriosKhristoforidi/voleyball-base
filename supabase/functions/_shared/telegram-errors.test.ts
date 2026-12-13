import { describe, expect, it } from "vitest";
import { classifyTelegramError, editKindMismatch, telegramErrorText } from "./telegram-errors";

const tg = (error_code: number, description: string) =>
  Object.assign(new Error(`Call failed! (${error_code}: ${description})`), { error_code, description });

describe("classifyTelegramError", () => {
  it("retries flood limits, Telegram outages, network and non-Telegram errors", () => {
    expect(classifyTelegramError(tg(429, "Too Many Requests: retry after 5"))).toBe("transient");
    expect(classifyTelegramError(tg(502, "Bad Gateway"))).toBe("transient");
    expect(classifyTelegramError(tg(401, "Unauthorized"))).toBe("transient");
    expect(classifyTelegramError(new Error("Network request failed"))).toBe("transient");
    expect(classifyTelegramError("boom")).toBe("transient");
  });

  it("gives up on refusals that will not change by themselves", () => {
    expect(classifyTelegramError(tg(403, "Forbidden: bot was kicked from the supergroup chat"))).toBe("permanent");
    expect(classifyTelegramError(tg(400, "Bad Request: chat not found"))).toBe("permanent");
    expect(classifyTelegramError(tg(400, "Bad Request: not enough rights to manage pinned messages in the chat"))).toBe("permanent");
    expect(classifyTelegramError(tg(400, "Bad Request: message can't be edited"))).toBe("permanent");
  });
});

describe("editKindMismatch", () => {
  it("spots editing text of a photo and a caption of a text message", () => {
    expect(editKindMismatch(tg(400, "Bad Request: there is no text in the message to edit"))).toBe("no_text");
    expect(editKindMismatch(tg(400, "Bad Request: there is no caption in the message to edit"))).toBe("no_caption");
    expect(editKindMismatch(tg(400, "Bad Request: chat not found"))).toBeNull();
  });

  it("reads Telegram's description first", () => {
    expect(telegramErrorText(tg(400, "Bad Request: x"))).toBe("Bad Request: x");
    expect(telegramErrorText(new Error("y"))).toBe("y");
  });
});
