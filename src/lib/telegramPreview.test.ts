import { describe, expect, it } from "vitest";
import { buildChangePreview, buildDebtsPreview, buildRatingPreview, buildReminderPreview, buildTeamsPreview, debtItems } from "./telegramPreview";
import { defaultBillableForStatus } from "./payments";
import type { GameDetail, ParticipantStatus, ParticipantWithPlayer } from "@/types/domain";
import { getRateGameUrl, getStatsUrl } from "./publicGameUrl";

describe("rating invite", () => {
  it("links to the rate page and stats", () => {
    expect(getRateGameUrl("g1")).toMatch(/\/games\/g1\/rate$/);
    expect(getStatsUrl()).toMatch(/\/stats$/);
  });

  it("preview mentions the game day and the rate link", () => {
    const text = buildRatingPreview({ id: "g1", game_date: "2026-12-03", title: null });
    expect(text).toContain("3 декабря");
    expect(text).toContain("/games/g1/rate");
    expect(text).toContain("/stats");
    expect(text).toContain("Ссылка работает до конца 5 декабря.");
    expect(buildRatingPreview({ id: "g1", game_date: "2026-12-31", title: null })).toContain("до конца 2 января.");
  });
});


function gp(id: string, name: string, status: ParticipantStatus, over: Partial<ParticipantWithPlayer> = {}): ParticipantWithPlayer {
  return {
    id, game_id: "g", player_id: id, status, has_paid: false, paid_amount: null, payment_method: null,
    is_billable: defaultBillableForStatus(status), played_minutes: null, attendance_note: null,
    payment_note: null, waitlisted_at: null, created_at: id, updated_at: "",
    player: { id, full_name: name, telegram_username: id === "a" ? "anya" : null } as ParticipantWithPlayer["player"],
    ...over,
  };
}
const game = (ps: ParticipantWithPlayer[]): GameDetail => ({
  id: "g", title: null, game_date: "2026-12-09", start_time: "20:00:00", end_time: "22:00:00", status: "planned",
  venue_id: "v", total_cost: 960, cost_source: "manual", max_players: 2, notes: null, price_per_player: null,
  telegram_reminder_sent_at: null, rating_invite_sent_at: null, rating_nudge_sent_at: null,
  tg_message_id: null, tg_message_photo: false, tg_with_payment: false, tg_pinned: false, tg_dirty_at: null, created_at: "", updated_at: "",
  venue: { currency: "KGS", name: "Зал" } as GameDetail["venue"], teams: [], participants: ps,
});

describe("reminder preview with a reserve", () => {
  it("lists only those going, then the reserve in queue order", () => {
    const text = buildReminderPreview(game([
      gp("a", "Аня", "confirmed"), gp("b", "Боря", "cancelled"), gp("c", "Вика", "attended"),
      gp("d", "Гена", "waitlist", { waitlisted_at: "2026-12-09T11:00:00Z" }),
      gp("e", "Дима", "waitlist", { waitlisted_at: "2026-12-09T10:00:00Z" }),
    ]), false);
    expect(text).toContain("Участники (2):\n1. Аня (@anya)\n2. Вика");
    expect(text).toContain("Лимит: 2/2");
    expect(text).toContain("Резерв (2):\n1. Дима\n2. Гена");
    expect(text).not.toContain("Боря");
  });
});

describe("debts", () => {
  it("unpaid billable participants with their share; paid and reserve skipped", () => {
    const g = game([gp("a", "Аня", "attended"), gp("c", "Вика", "attended", { has_paid: true }), gp("d", "Гена", "waitlist")]);
    expect(debtItems(g)).toEqual([
      { participant_id: "a", amount: 480, full_name: "Аня", telegram_username: "anya", game_date: "2026-12-09", currency: "KGS" },
    ]);
  });

  it("preview mirrors the bot message", () => {
    expect(buildDebtsPreview([
      { participant_id: "a", amount: 480, full_name: "Аня", telegram_username: "anya", game_date: "2026-12-09", currency: "KGS" },
      { participant_id: "b", amount: 1200.4, full_name: "Дима", telegram_username: null, game_date: "2026-12-02", currency: "KGS" },
    ])).toBe(["💸 Напоминание об оплате", "", "@anya — 480 сом (9 дек)", "Дима — 1 201 сом (2 дек)"].join("\n"));
  });
});

describe("change notice", () => {
  const base = { game_date: "2026-12-12", start_time: null, end_time: null, venue: null, cancelled: false };
  it("mirrors the bot: time and place set", () => {
    expect(
      buildChangePreview({ ...base, start_time: "21:00:00", end_time: "23:00:00", venue: "СК «Динамо»" }, base),
    ).toBe(
      ["📌 Изменения в игре Сб, 12 декабря:", "🕘 21:00 – 23:00 (было: время уточним)", "📍 СК «Динамо» (было: место уточним)"].join("\n"),
    );
  });
  it("cancellation and nothing-changed", () => {
    expect(buildChangePreview({ ...base, cancelled: true }, base)).toBe("❌ Игра Сб, 12 декабря отменена");
    expect(buildChangePreview(base, base)).toBeNull();
  });
});

describe("reminder without a time or place", () => {
  it("says it will be announced", () => {
    const g = game([]);
    const text = buildReminderPreview({ ...g, start_time: null, end_time: null, venue: null }, false);
    expect(text).toContain("🕘 время уточним\n📍 место уточним");
  });
});

describe("teams preview", () => {
  const team = (id: string, name: string, color: string, sort_order: number, members: string[]) =>
    ({ id, game_id: "g", name, color, sort_order, created_at: "", updated_at: "", members });

  it("lists only the chosen teams; a shared player shows in both; the rest are «Без команды»", () => {
    const g = {
      ...game([
        gp("a", "Аня", "attended"), gp("b", "Боря", "attended"), gp("c", "Вика", "attended"),
        gp("d", "Гена", "confirmed"), gp("e", "Дима", "attended"),
      ]),
      teams: [
        team("t1", "Синие", "blue", 0, ["a", "b", "d"]),
        team("t2", "Красные", "red", 1, ["a", "c"]),
        team("t3", "Зелёные", "emerald", 2, ["e"]),
      ],
    };
    const text = buildTeamsPreview(g, ["t1", "t2"]);
    expect(text).toContain("🔵 Синие — 2\n1. Аня (@anya)\n2. Боря");
    expect(text).toContain("🔴 Красные — 2\n1. Аня (@anya)\n2. Вика");
    expect(text).not.toContain("Зелёные");
    expect(text).not.toContain("Гена");
    expect(text).toContain("⚪️ Без команды — 1\n1. Дима");
  });

  it("empty choice means every team, as in the bot", () => {
    const g = { ...game([gp("a", "Аня", "attended")]), teams: [team("t1", "Синие", "blue", 0, ["a"])] };
    expect(buildTeamsPreview(g, [])).toBe(buildTeamsPreview(g));
    expect(buildTeamsPreview(g, [])).toContain("🔵 Синие — 1");
  });
});

describe("«С QR» caption limit", () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    gp(`p${i}`, `Игрок Длинное Имя ${i}`, "confirmed", {
      player: { id: `p${i}`, full_name: `Игрок Длинное Имя ${i}`, telegram_username: `long_nick_${i}` } as ParticipantWithPlayer["player"],
    }));

  it("switches to counts when the list outgrows 1024 characters, like the bot", () => {
    const g = { ...game(many), max_players: 50 };
    const withQr = buildReminderPreview(g, true);
    expect(withQr.length).toBeLessThanOrEqual(1024);
    expect(withQr).toContain("Идут: 40 из 50");
    expect(withQr).toContain("Список — по ссылке 🔗");
    expect(withQr).not.toContain("Участники (");
    // Without QR it is a text message: the full list stays.
    expect(buildReminderPreview(g, false)).toContain("Участники (40):");
  });

  it("keeps the full list while it fits", () => {
    expect(buildReminderPreview(game([gp("a", "Аня", "confirmed")]), true)).toContain("Участники (1):");
  });
});
