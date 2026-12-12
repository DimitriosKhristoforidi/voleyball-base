import { describe, expect, it } from "vitest";
import { buildRatingMessage, buildReminderMessage, buildTeamsMessage, ratingDeadline } from "./telegram-message.ts";
import type { GameRow } from "./game-data.ts";

const many = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => ({ full_name: `${prefix} Игроков ${i}`, telegram_username: `${prefix}_player_${i}` }));

const game: GameRow = {
  id: "g1", title: null, game_date: "2026-12-09", start_time: "20:00:00", end_time: "22:00:00",
  status: "planned", max_players: 30, notes: null, total_cost: null, telegram_reminder_sent_at: null,
  venue: null, players: many(30, "Идёт"), reserve: many(5, "Резерв"),
  participants_billing: [], teams: [], roster: [],
};

describe("reminder", () => {
  it("full list with the reserve; compact gives counts and fits a caption", () => {
    const full = buildReminderMessage(game, "https://x.app");
    expect(full).toContain("Участники (30):");
    expect(full).toContain("Резерв (5):\n1. Резерв Игроков 0");
    expect(full.length).toBeGreaterThan(1024);
    const compact = buildReminderMessage(game, "https://x.app", { compact: true });
    expect(compact).toContain("Идут: 30 из 30\nРезерв: 5");
    expect(compact).not.toContain("Игроков");
    expect(compact.length).toBeLessThanOrEqual(1024);
  });
});

describe("rating deadline", () => {
  it("is the end of the second day after the game", () => {
    expect(ratingDeadline("2026-12-09")).toBe("11 декабря");
    expect(ratingDeadline("2026-12-31")).toBe("2 января");
    expect(buildRatingMessage(game, "https://x.app")).toContain("Ссылка работает до конца 11 декабря.");
  });
});

describe("game without a time or place", () => {
  it("says it will be announced", () => {
    const text = buildReminderMessage({ ...game, start_time: null, end_time: null, venue: null }, "https://x.app");
    expect(text).toContain("🕘 время уточним\n📍 место уточним");
  });
});

describe("teams message", () => {
  const r = (player_id: string, full_name: string, status = "attended") =>
    ({ player_id, full_name, telegram_username: null, status });
  const g: GameRow = {
    ...game,
    roster: [r("a", "Аня"), r("b", "Боря"), r("c", "Вика"), r("d", "Гена", "confirmed"), r("e", "Дима")],
    teams: [
      { id: "t1", name: "Синие", color: "blue", sort_order: 0, members: ["a", "b", "d"] },
      { id: "t2", name: "Красные", color: "red", sort_order: 1, members: ["a", "c"] },
      { id: "t3", name: "Зелёные", color: "emerald", sort_order: 2, members: ["e"] },
    ],
  };

  it("lists the chosen teams; a shared player is in both; the rest are «Без команды»", () => {
    const text = buildTeamsMessage(g, "https://x.app", ["t1", "t2"]);
    expect(text).toContain("🔵 Синие — 2\n1. Аня\n2. Боря");
    expect(text).toContain("🔴 Красные — 2\n1. Аня\n2. Вика");
    expect(text).not.toContain("Зелёные");
    expect(text).not.toContain("Гена");
    expect(text).toContain("⚪️ Без команды — 1\n1. Дима");
  });

  it("sends every team when none are chosen", () => {
    expect(buildTeamsMessage(g, "https://x.app")).toContain("Зелёные — 1\n1. Дима");
  });
});
