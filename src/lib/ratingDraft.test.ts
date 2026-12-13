// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { PLAYER_ALL_SKILL_FIELDS, type SkillScores } from "@/types/domain";
import {
  buildSubmission,
  cardValues,
  clearDraft,
  confirmCard,
  editCard,
  loadDraft,
  forgetMe,
  loadMe,
  saveDraft,
  saveMe,
  whoView,
  type Draft,
} from "./ratingDraft";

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

  it("ignores drafts saved on the old 1..5 scale", () => {
    localStorage.setItem("vb-rate-draft:g1", JSON.stringify({ raterId: "p1", index: 0, scores: {} }));
    expect(loadDraft("g1")).toBeNull();
    saveDraft("g1", { raterId: "p1", index: 0, scores: {} });
    expect(localStorage.getItem("vb-rate-draft:v2:g1")).not.toBeNull();
  });

  it("returns null for corrupted storage", () => {
    localStorage.setItem("vb-rate-draft:v2:g1", "{not json");
    expect(loadDraft("g1")).toBeNull();
  });

  it("remembers who I am", () => {
    expect(loadMe()).toBeNull();
    saveMe({ playerId: "p3", secret: "s" });
    expect(loadMe()).toEqual({ playerId: "p3", secret: "s" });
  });

  it("drops the old unconfirmed vb-rate-me", () => {
    localStorage.setItem("vb-rate-me", "x");
    expect(loadMe()).toBeNull();
    expect(localStorage.getItem("vb-rate-me")).toBeNull();
  });

  it("garbage in vb-me is null", () => {
    localStorage.setItem("vb-me", "{oops");
    expect(loadMe()).toBeNull();
    localStorage.setItem("vb-me", JSON.stringify({ playerId: 1 }));
    expect(loadMe()).toBeNull();
  });

  it("builds a submission from rated players only, in order", () => {
    expect(buildSubmission(["a", "b", "c"], { c: s, a: s, b: "skip" })).toEqual([
      { ratee_id: "a", ...s },
      { ratee_id: "c", ...s },
    ]);
  });

  describe("card edits count only after «Дальше»", () => {
    const prefill = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 3])) as SkillScores;
    const base: Draft = { raterId: "me", index: 0, scores: {} };

    it("an edited card that was not confirmed is not submitted", () => {
      const d = editCard(base, "a", { ...prefill, skill_serve: 5 });
      expect(cardValues(d, "a", prefill).skill_serve).toBe(5);
      expect(buildSubmission(["a"], d.scores)).toEqual([]);
    });

    it("confirming moves the edit into the submission", () => {
      const edited = editCard(base, "a", { ...prefill, skill_serve: 5 });
      const d = confirmCard(edited, "a", cardValues(edited, "a", prefill));
      expect(d.edits?.a).toBeUndefined();
      expect(buildSubmission(["a"], d.scores)).toEqual([{ ratee_id: "a", ...prefill, skill_serve: 5 }]);
    });

    it("re-editing a confirmed card keeps the confirmed scores until confirmed again", () => {
      const confirmed = confirmCard(base, "a", prefill);
      const d = editCard(confirmed, "a", { ...prefill, skill_block: 1 });
      expect(cardValues(d, "a", prefill).skill_block).toBe(1);
      expect(buildSubmission(["a"], d.scores)).toEqual([{ ratee_id: "a", ...prefill }]);
    });

    it("skipping drops the pending edit", () => {
      const d = confirmCard(editCard(base, "a", { ...prefill, skill_serve: 5 }), "a", "skip");
      expect(d.edits?.a).toBeUndefined();
      expect(buildSubmission(["a"], d.scores)).toEqual([]);
      expect(cardValues(d, "a", prefill)).toEqual(prefill);
    });

    it("loads drafts saved before edits existed", () => {
      saveDraft("g1", { raterId: "p1", index: 0, scores: { a: s } });
      expect(cardValues(loadDraft("g1")!, "a", prefill)).toEqual(s);
    });
  });

  describe("who screen for a remembered device", () => {
    const players = [
      { id: "a", already_rated: false },
      { id: "b", already_rated: true },
    ];
    it("shows only me when I attended and have not rated", () => {
      expect(whoView(players, "a")).toEqual({ kind: "me", playerId: "a" });
    });
    it("says I already rated", () => {
      expect(whoView(players, "b")).toEqual({ kind: "done", playerId: "b" });
    });
    it("shows everyone when the device forgot me or I did not attend", () => {
      expect(whoView(players, null)).toEqual({ kind: "all" });
      expect(whoView(players, "zzz")).toEqual({ kind: "all" });
    });
    it("forgetMe clears the remembered player", () => {
      saveMe({ playerId: "a", secret: "s" });
      forgetMe();
      expect(loadMe()).toBeNull();
    });
  });
});
