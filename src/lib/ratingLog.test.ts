import { describe, expect, it } from "vitest";
import { PLAYER_ALL_SKILL_FIELDS, type SkillScores } from "@/types/domain";
import { scoreAvg, toLogGames, toLogSubmissions, type RawSubmission } from "./ratingLog";

function s(v: number, serve = v): SkillScores {
  const out = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillScores;
  out.skill_serve = serve;
  return out;
}

describe("scoreAvg", () => {
  it("averages the 11 scores to one decimal", () => {
    expect(scoreAvg(s(7))).toBe(7);
    expect(scoreAvg(s(7, 9))).toBe(7.2);
    expect(scoreAvg(s(1, 10))).toBe(1.8);
  });
});

describe("toLogSubmissions", () => {
  const rows: RawSubmission[] = [
    {
      id: "s2", rater_id: "p2", created_at: "2026-12-09T15:00:00Z", rater: { full_name: "Марина" },
      player_ratings: [{ ratee_id: "p1", ratee: { full_name: "Алексей" }, ...s(4) }],
    },
    {
      id: "s1", rater_id: "p1", created_at: "2026-12-09T14:00:00Z", rater: null,
      player_ratings: [
        { ratee_id: "p3", ratee: { full_name: "Тимур" }, ...s(9) },
        { ratee_id: "p4", ratee: null, ...s(5) },
        { ratee_id: "p2", ratee: { full_name: "Марина" }, ...s(7, 9) },
      ],
    },
  ];

  it("orders submissions by time and entries by name, with averages", () => {
    const out = toLogSubmissions(rows);
    expect(out.map((x) => x.id)).toEqual(["s1", "s2"]);
    expect(out[0].entries.map((e) => e.ratee_name)).toEqual(["Марина", "Тимур", "Удалённый игрок"]);
    expect(out[0].entries[0].avg).toBe(7.2);
    expect(out[0].entries[0].skill_serve).toBe(9);
  });

  it("names deleted players", () => {
    expect(toLogSubmissions(rows)[0].rater_name).toBe("Удалённый игрок");
  });
});

describe("toLogGames", () => {
  it("groups submissions per game, newest game first", () => {
    const g = (game_date: string, start_time = "20:00:00", venue: string | null = "Арена") => ({
      game_date, start_time, venue: venue ? { name: venue } : null,
    });
    const out = toLogGames([
      { game_id: "a", game: g("2026-12-01") },
      { game_id: "b", game: g("2026-12-08", "18:00:00", null) },
      { game_id: "a", game: g("2026-12-01") },
      { game_id: "c", game: g("2026-12-08", "20:00:00") },
      { game_id: "x", game: null },
    ]);
    expect(out).toEqual([
      { game_id: "c", game_date: "2026-12-08", start_time: "20:00:00", venue_name: "Арена", raters: 1 },
      { game_id: "b", game_date: "2026-12-08", start_time: "18:00:00", venue_name: null, raters: 1 },
      { game_id: "a", game_date: "2026-12-01", start_time: "20:00:00", venue_name: "Арена", raters: 2 },
    ]);
  });
});
