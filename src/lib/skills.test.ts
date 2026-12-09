import { describe, expect, it } from "vitest";
import { PLAYER_ALL_SKILL_FIELDS, type SkillScores, type SkillValues } from "@/types/domain";
import { effectiveSkills, groupAverage, overallRating, prefillScore } from "./skills";

const TODAY = "2026-12-03";
const all = (v: number | null) =>
  Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillValues;
const scores = (v: number, serve = v) => ({ ...all(v), skill_serve: serve }) as SkillScores;

describe("effectiveSkills (peers only, 1..10)", () => {
  it("has no skills with only 2 ratings", () => {
    const r = effectiveSkills([
      { game_date: "2026-12-02", skills: scores(6) },
      { game_date: "2026-12-02", skills: scores(8) },
    ], TODAY);
    expect(r).toEqual({ skills: all(null), peer_count: 2, source: "none" });
  });
  it("averages at 3 ratings, rounded to 0.1", () => {
    const r = effectiveSkills([
      { game_date: "2026-12-02", skills: scores(8, 6) },
      { game_date: "2026-12-02", skills: scores(8, 8) },
      { game_date: "2026-11-30", skills: scores(8, 8) },
    ], TODAY);
    expect(r.source).toBe("peers");
    expect(r.skills.skill_serve).toBe(7.3);
    expect(r.skills.skill_block).toBe(8);
  });
  it("ignores ratings older than 90 days", () => {
    const r = effectiveSkills([
      { game_date: "2026-12-02", skills: scores(2) },
      { game_date: "2026-12-02", skills: scores(2) },
      { game_date: "2026-08-25", skills: scores(2) },
    ], TODAY);
    expect(r.source).toBe("none");
    expect(r.peer_count).toBe(2);
  });
  it("no ratings → no skills", () => {
    expect(effectiveSkills([], TODAY)).toEqual({ skills: all(null), peer_count: 0, source: "none" });
  });
});

describe("overallRating", () => {
  it("averages set skills", () => {
    expect(overallRating(all(8))).toBe(8);
    expect(overallRating({ ...all(null), skill_serve: 7, skill_block: 8 })).toBe(7.5);
    expect(overallRating(all(null))).toBeNull();
  });
});

describe("groupAverage", () => {
  it("skips nulls per skill", () => {
    const g = groupAverage([{ ...all(null), skill_serve: 4 }, { ...all(null), skill_serve: 9 }, all(null)]);
    expect(g.skill_serve).toBe(6.5);
    expect(g.skill_block).toBeNull();
  });
});

describe("prefillScore", () => {
  it("rounds and clamps to 1..10, null → 5", () => {
    expect(prefillScore(7.5)).toBe(8);
    expect(prefillScore(7.3)).toBe(7);
    expect(prefillScore(0)).toBe(1);
    expect(prefillScore(12)).toBe(10);
    expect(prefillScore(null)).toBe(5);
  });
});
