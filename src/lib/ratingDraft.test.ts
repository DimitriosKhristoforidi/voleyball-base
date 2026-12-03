// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { PLAYER_ALL_SKILL_FIELDS, type SkillScores } from "@/types/domain";
import { buildSubmission, clearDraft, loadDraft, loadMe, saveDraft, saveMe } from "./ratingDraft";

const s = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 4])) as SkillScores;

beforeEach(() => localStorage.clear());

describe("rating draft", () => {
  it("round-trips a draft per game", () => {
    saveDraft("g1", { raterId: "p1", index: 2, scores: { a: s, b: "skip" } });
    expect(loadDraft("g1")).toEqual({ raterId: "p1", index: 2, scores: { a: s, b: "skip" } });
    expect(loadDraft("g2")).toBeNull();
    clearDraft("g1");
    expect(loadDraft("g1")).toBeNull();
  });

  it("returns null for corrupted storage", () => {
    localStorage.setItem("vb-rate-draft:g1", "{not json");
    expect(loadDraft("g1")).toBeNull();
  });

  it("remembers who I am", () => {
    expect(loadMe()).toBeNull();
    saveMe("p3");
    expect(loadMe()).toBe("p3");
  });

  it("builds a submission from rated players only, in order", () => {
    expect(buildSubmission(["a", "b", "c"], { c: s, a: s, b: "skip" })).toEqual([
      { ratee_id: "a", ...s },
      { ratee_id: "c", ...s },
    ]);
  });
});
