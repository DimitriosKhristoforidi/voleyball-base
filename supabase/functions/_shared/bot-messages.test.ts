import { describe, expect, it } from "vitest";
import {
  buildChangeMessage,
  chatIdAllowed,
  buildDebtsMessage,
  buildNudgeMessage,
  buildPromotedMessage,
  parseRsvpData,
  rsvpAnswer,
  rsvpKeyboard,
  splitMessage,
} from "./bot-messages.ts";

const G = "f0000000-0000-0000-0000-000000000001";

describe("rsvp buttons", () => {
  it("round-trips through callback_data within Telegram's 64 bytes", () => {
    const kb = rsvpKeyboard(G, true);
    const [inBtn, outBtn] = kb.inline_keyboard[0];
    expect(inBtn.text).toBe("✅ Иду");
    expect(outBtn.text).toBe("❌ Не иду");
    expect(new TextEncoder().encode(inBtn.callback_data).length).toBeLessThanOrEqual(64);
    expect(parseRsvpData(inBtn.callback_data)).toEqual({ gameId: G, going: true, withPayment: true });
    expect(parseRsvpData(rsvpKeyboard(G, false).inline_keyboard[0][1].callback_data)).toEqual({
      gameId: G, going: false, withPayment: false,
    });
  });

  it("ignores foreign callback data", () => {
    expect(parseRsvpData("rsvp:nope:in")).toBeNull();
    expect(parseRsvpData("other")).toBeNull();
  });
});

describe("rsvpAnswer", () => {
  it("explains every outcome", () => {
    expect(rsvpAnswer({ result: "joined" })).toBe("Записал! Ты в составе ✅");
    expect(rsvpAnswer({ result: "waitlist", position: 2 })).toBe("Мест нет — ты в резерве №2");
    expect(rsvpAnswer({ result: "already", position: 1 })).toBe("Ты уже в резерве №1");
    expect(rsvpAnswer({ result: "already" })).toBe("Ты уже в списке");
    expect(rsvpAnswer({ result: "left" })).toBe("Понял, ты не идёшь");
    expect(rsvpAnswer({ result: "marked" })).toBe("Отметка уже стоит — напиши админу");
    expect(rsvpAnswer({ result: "closed" })).toBe("Запись закрыта");
    expect(rsvpAnswer({ result: "not_found" })).toBe("Тебя и так нет в списке этой игры 👌");
    expect(rsvpAnswer({ result: "joined", created: true })).toBe("Привет! Добавил тебя в список игроков и записал ✅");
    expect(rsvpAnswer({ result: "waitlist", position: 1, created: true })).toBe(
      "Привет! Добавил тебя в список игроков. Мест нет — ты в резерве №1",
    );
  });
});

describe("messages", () => {
  it("promoted player is mentioned with the game day", () => {
    expect(buildPromotedMessage("Вика", "vika", "2026-12-11")).toBe(
      "@vika, освободилось место — ты в основном составе на Пт, 11 декабря 🏐",
    );
    expect(buildPromotedMessage("Вика", null, "2026-12-11")).toBe(
      "Вика, освободилось место — ты в основном составе на Пт, 11 декабря 🏐",
    );
  });

  it("nudge lists who has not rated yet", () => {
    const text = buildNudgeMessage(
      { id: G, game_date: "2026-12-11", title: null },
      [{ full_name: "Аня", telegram_username: "anya" }, { full_name: "Дима", telegram_username: null }],
      "https://x.app/",
    );
    expect(text).toContain("Ещё не оценили игру Пт, 11 декабря:");
    expect(text).toContain("@anya\nДима");
    expect(text).toContain(`👉 https://x.app/games/${G}/rate`);
    expect(text).toContain("ссылка работает до конца 13 декабря.");
  });

  it("debts: one line per debtor, nick or name, amount and game day", () => {
    const text = buildDebtsMessage([
      { full_name: "Аня", telegram_username: "@anya", amount: 480, currency: "KGS", game_date: "2026-12-09" },
      { full_name: "Дима", telegram_username: null, amount: 1200.4, currency: "KGS", game_date: "2026-12-02" },
    ]);
    expect(text).toBe(
      ["💸 Напоминание об оплате", "", "@anya — 480 сом (9 дек)", "Дима — 1 201 сом (2 дек)"].join("\n"),
    );
  });
});

describe("splitMessage", () => {
  it("keeps short text whole and splits long text by lines under the limit", () => {
    expect(splitMessage("a\nb")).toEqual(["a\nb"]);
    const lines = Array.from({ length: 300 }, (_, i) => `@player${i} — 480 сом (9 дек)`);
    const parts = splitMessage(lines.join("\n"));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 4000)).toBe(true);
    expect(parts.join("\n")).toBe(lines.join("\n"));
  });
});

describe("buildChangeMessage", () => {
  it("lists only what changed, with the old value", () => {
    expect(
      buildChangeMessage(
        { game_date: "2026-12-12", time: "21:00 – 23:00", venue: "СК «Динамо»" },
        { game_date: "2026-12-12", time: "", venue: null },
      ),
    ).toBe(
      [
        "📌 Изменения в игре Сб, 12 декабря:",
        "🕘 21:00 – 23:00 (было: время уточним)",
        "📍 СК «Динамо» (было: место уточним)",
      ].join("\n"),
    );
    expect(
      buildChangeMessage(
        { game_date: "2026-12-13", time: "20:00", venue: "Зал" },
        { game_date: "2026-12-12", time: "20:00", venue: "Зал" },
      ),
    ).toBe("📌 Изменения в игре Вс, 13 декабря:\n📅 Вс, 13 декабря (было: Сб, 12 декабря)");
    expect(buildChangeMessage({ game_date: "2026-12-12", time: "", venue: null }, { game_date: "2026-12-12", time: "", venue: null })).toBeNull();
    expect(
      buildChangeMessage(
        { game_date: "2026-12-12", time: "20:00", venue: "Зал", cancelled: true },
        { game_date: "2026-12-12", time: "20:00", venue: "Зал" },
      ),
    ).toBe("❌ Игра Сб, 12 декабря отменена");
  });
});

describe("chatIdAllowed", () => {
  it("only a group admin sees the chat id", () => {
    expect(chatIdAllowed("supergroup", "administrator")).toBe(true);
    expect(chatIdAllowed("group", "creator")).toBe(true);
    expect(chatIdAllowed("supergroup", "member")).toBe(false);
    expect(chatIdAllowed("private", "member")).toBe(false);
    expect(chatIdAllowed("private", "creator")).toBe(false);
  });
});
