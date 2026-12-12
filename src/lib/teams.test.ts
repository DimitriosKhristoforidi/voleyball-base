import { describe, expect, it } from "vitest";
import { computeAutoSplit, playerStrengths, teamStrength } from "./teams";
import { PLAYER_ALL_SKILL_FIELDS, type ParticipantWithPlayer, type SkillValues } from "@/types/domain";

const all = (v: number) => Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillValues;

function part(id: string, status = "attended"): ParticipantWithPlayer {
  return {
    id,
    player_id: `p-${id}`,
    status,
    team_id: status === "absent" ? "t1" : null,
    player: { id: `p-${id}`, full_name: id },
  } as unknown as ParticipantWithPlayer;
}
const teamOf = (split: { participantId: string; teamId: string | null }[], id: string) =>
  split.find((s) => s.participantId === id)?.teamId;

describe("computeAutoSplit", () => {
  it("splits evenly by count when nobody is rated", () => {
    const ps = ["A", "B", "C", "D", "E", "F"].map((id) => part(id));
    const split = computeAutoSplit(ps, ["t1", "t2"]);
    expect(split.filter((s) => s.teamId === "t1")).toHaveLength(3);
    expect(split.filter((s) => s.teamId === "t2")).toHaveLength(3);
  });

  it("balances by effective skills from the map", () => {
    const ps = [part("A"), part("B"), part("C")];
    const eff = new Map([["p-A", all(10)], ["p-B", all(5)], ["p-C", all(5)]]);
    const split = computeAutoSplit(ps, ["t1", "t2"], eff);
    expect(teamOf(split, "B")).toBe(teamOf(split, "C"));
    expect(teamOf(split, "A")).not.toBe(teamOf(split, "B"));
  });

  it("treats unrated players as the average of the rated ones", () => {
    // Rated: A = 110 (all 10), B = 22 (all 2). Unrated C, D, E, F count as 66 each.
    const ps = ["A", "B", "C", "D", "E", "F"].map((id) => part(id));
    const eff = new Map([["p-A", all(10)], ["p-B", all(2)]]);
    const split = computeAutoSplit(ps, ["t1", "t2"], eff);
    const power = (id: string) => (id === "A" ? 110 : id === "B" ? 22 : 66);
    const total = (t: string) =>
      split.filter((s) => s.teamId === t).reduce((acc, s) => acc + power(s.participantId), 0);
    expect(Math.abs(total("t1") - total("t2"))).toBeLessThanOrEqual(66);
    expect(split.filter((s) => s.teamId === "t1")).toHaveLength(3);
  });

  it("only players marked «пришёл» go into teams", () => {
    const split = computeAutoSplit(
      [part("A"), part("B"), part("C", "confirmed"), part("D", "invited")],
      ["t1", "t2"],
    );
    expect(split.map((s) => s.participantId).sort()).toEqual(["A", "B"]);
  });

  it("benches absent players", () => {
    const split = computeAutoSplit([part("A"), part("X", "absent")], ["t1", "t2"]);
    expect(teamOf(split, "X")).toBeNull();
  });

  it("strengths shown on the board match the split: unrated = average of rated", () => {
    const ps = [part("A"), part("B"), part("C"), part("X", "absent")];
    const eff = new Map([["p-A", all(10)], ["p-B", all(2)], ["p-X", all(10)]]);
    const s = playerStrengths(ps, eff);
    expect(s.get("A")).toBe(110);
    expect(s.get("B")).toBe(22);
    expect(s.get("C")).toBe(66);
    expect(s.has("X")).toBe(false);
    expect(playerStrengths(ps, new Map()).size).toBe(0);
  });

  it("team strength is a whole number even with one-decimal averages", () => {
    const odd = { ...all(7.3), skill_serve: 8.1, skill_block: 6.4 };
    const ps = [part("A"), part("B")];
    const s = playerStrengths(ps, new Map([["p-A", odd], ["p-B", odd]]));
    expect(teamStrength(["A", "B"], s)).toBe(Math.round(2 * (7.3 * 9 + 8.1 + 6.4)));
    expect(Number.isInteger(teamStrength(["A"], s))).toBe(true);
  });
});
