import { describe, expect, it } from "vitest";
import { positionsText, telegramHref } from "./players";

describe("positionsText", () => {
  it("translates known positions and keeps unknown ones", () => {
    expect(positionsText(["setter", "libero", "coach"])).toBe("Связующий, Либеро, coach");
    expect(positionsText(null)).toBe("");
  });
});

describe("telegramHref", () => {
  it("prefers explicit url, else builds t.me from username", () => {
    expect(telegramHref({ telegram_url: "https://t.me/x", telegram_username: "y" })).toBe("https://t.me/x");
    expect(telegramHref({ telegram_url: null, telegram_username: "@kim" })).toBe("https://t.me/kim");
    expect(telegramHref({ telegram_url: null, telegram_username: "" })).toBeNull();
  });
});
