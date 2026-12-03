import { describe, expect, it } from "vitest";
import { PLAYER_ALL_SKILL_FIELDS, type SkillScores, type SkillValues } from "@/types/domain";
import { effectiveSkills, groupAverage, overallRating, prefillScore } from "./skills";

const TODAY = "2026-12-03";
const all = (v: number | null) =>
  Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillValues;
const scores = (v: number, serve = v) => ({ ...all(v), skill_serve: serve }) as SkillScores;

describe("effectiveSkills", () => {
  const manual = { ...all(4) };
  it("keeps manual skills with only 2 peer ratings", () => {
    const r = effectiveSkills(manual, [
      { game_date: "2026-12-02", skills: scores(3) },
      { game_date: "2026-12-02", skills: scores(4) },
    ], TODAY);
    expect(r.source).toBe("manual");
    expect(r.peer_count).toBe(2);
    expect(r.skills.skill_serve).toBe(4);
  });
  it("switches to the peer average at 3 ratings, rounded to 0.1", () => {
    const r = effectiveSkills(manual, [
      { game_date: "2026-12-02", skills: scores(4, 3) },
      { game_date: "2026-12-02", skills: scores(4, 4) },
      { game_date: "2026-11-30", skills: scores(4, 4) },
    ], TODAY);
    expect(r.source).toBe("peers");
    expect(r.skills.skill_serve).toBe(3.7);
  });
  it("ignores ratings older than 90 days", () => {
    const r = effectiveSkills(manual, [
      { game_date: "2026-12-02", skills: scores(1) },
      { game_date: "2026-12-02", skills: scores(1) },
      { game_date: "2026-08-25", skills: scores(1) },
    ], TODAY);
    expect(r.source).toBe("manual");
    expect(r.peer_count).toBe(2);
  });
  it("keeps null manual skills when there are no ratings", () => {
    expect(effectiveSkills(all(null), [], TODAY).skills.skill_block).toBeNull();
  });
});

describe("overallRating", () => {
  it("averages set skills", () => {
    expect(overallRating(all(4))).toBe(4);
    expect(overallRating({ ...all(null), skill_serve: 3, skill_block: 4 })).toBe(3.5);
    expect(overallRating(all(null))).toBeNull();
  });
});

describe("groupAverage", () => {
  it("skips nulls per skill", () => {
    const g = groupAverage([{ ...all(null), skill_serve: 2 }, { ...all(null), skill_serve: 5 }, all(null)]);
    expect(g.skill_serve).toBe(3.5);
    expect(g.skill_block).toBeNull();
  });
});

describe("prefillScore", () => {
  it("rounds and clamps to 1..5, null → 3", () => {
    expect(prefillScore(3.6)).toBe(4);
    expect(prefillScore(0)).toBe(1);
    expect(prefillScore(null)).toBe(3);
    expect(prefillScore(5.2)).toBe(5);
  });
});
