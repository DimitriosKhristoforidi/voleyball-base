import { describe, expect, it } from "vitest";
import { reminderContent } from "./pinned-reminder.ts";
import type { GameRow } from "./game-data.ts";

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ full_name: `Игрок Длинное Имя ${i}`, telegram_username: `long_nick_${i}` }));
const game: GameRow = {
  id: "g1", title: null, game_date: "2026-12-12", start_time: null, end_time: null,
  status: "planned", max_players: null, notes: null, total_cost: null, telegram_reminder_sent_at: null,
  venue: null, players: people(3), reserve: [], participants_billing: [], teams: [], roster: [],
};

describe("reminderContent", () => {
  it("text message keeps the full list and the buttons", () => {
    const c = reminderContent({ ...game, players: people(40) }, "https://x.app", { photo: false, withPayment: false });
    expect(c.text).toContain("Участники (40):");
    expect(c.keyboard.inline_keyboard[0]).toHaveLength(2);
  });
  it("photo caption falls back to counts when the list is too long", () => {
    const c = reminderContent({ ...game, players: people(40) }, "https://x.app", { photo: true, withPayment: true });
    expect(c.text.length).toBeLessThanOrEqual(1024);
    expect(c.text).toContain("Идут: 40");
  });
  it("cancelled game: no buttons", () => {
    const c = reminderContent({ ...game, status: "cancelled" }, "https://x.app", { photo: false, withPayment: false });
    expect(c.keyboard.inline_keyboard).toEqual([]);
    expect(c.text).toContain("⚠️ Игра отменена");
  });
});
