import { describe, expect, it } from "vitest";
import { playerStrengths, splitPlayers, teamCountFor, teamStrength } from "./teams";
import { PLAYER_ALL_SKILL_FIELDS, type ParticipantWithPlayer, type SkillValues } from "@/types/domain";

const all = (v: number) => Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillValues;

function part(id: string, status = "attended"): ParticipantWithPlayer {
  return {
    id: `gp-${id}`,
    player_id: id,
    status,
    player: { id, full_name: id },
  } as unknown as ParticipantWithPlayer;
}
const people = (n: number) => Array.from({ length: n }, (_, i) => part(`P${i + 1}`));
const sizes = (groups: string[][]) => groups.map((g) => g.length).sort((a, b) => b - a);

describe("teamCountFor", () => {
  it("makes teams of six, at least two, none below four players", () => {
    expect(teamCountFor(3)).toBe(0);
    expect(teamCountFor(4)).toBe(2);
    expect(teamCountFor(12)).toBe(2);
    expect(teamCountFor(17)).toBe(2);
    expect(teamCountFor(18)).toBe(3);
    expect(teamCountFor(24)).toBe(4);
  });
});

describe("splitPlayers", () => {
  it("splits evenly: 4 → 2+2, 12 → 6+6, 14 → 7+7, 18 → 6+6+6, 20 → 7+7+6", () => {
    expect(sizes(splitPlayers(people(3)))).toEqual([]);
    expect(sizes(splitPlayers(people(4)))).toEqual([2, 2]);
    expect(sizes(splitPlayers(people(12)))).toEqual([6, 6]);
    expect(sizes(splitPlayers(people(14)))).toEqual([7, 7]);
    expect(sizes(splitPlayers(people(18)))).toEqual([6, 6, 6]);
    expect(sizes(splitPlayers(people(20)))).toEqual([7, 7, 6]);
  });

  it("keeps sizes within one even with strong players", () => {
    const ps = people(19);
    const eff = new Map(ps.map((p, i) => [p.player_id, all(i < 3 ? 10 : 2)]));
    expect(sizes(splitPlayers(ps, eff))).toEqual([7, 6, 6]);
  });

  it("puts every player in exactly one team, by player id", () => {
    const groups = splitPlayers(people(14));
    expect(groups.flat().sort()).toEqual(people(14).map((p) => p.player_id).sort());
  });

  it("balances by effective skills from the map", () => {
    const ps = [part("A"), part("B"), part("C"), part("D")];
    const eff = new Map([["A", all(10)], ["B", all(9)], ["C", all(2)], ["D", all(1)]]);
    const groups = splitPlayers(ps, eff);
    const teamOf = (id: string) => groups.findIndex((g) => g.includes(id));
    expect(teamOf("A")).not.toBe(teamOf("B"));
    expect(teamOf("C")).not.toBe(teamOf("D"));
  });

  it("takes only players marked «пришёл»", () => {
    const groups = splitPlayers([...people(4), part("X", "confirmed"), part("Y", "absent")]);
    expect(groups.flat()).not.toContain("X");
    expect(groups.flat()).not.toContain("Y");
  });
});

describe("playerStrengths", () => {
  it("keys by player id; unrated = average of rated; only «пришёл»", () => {
    const ps = [part("A"), part("B"), part("C"), part("X", "absent")];
    const eff = new Map([["A", all(10)], ["B", all(2)], ["X", all(10)]]);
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
    const s = playerStrengths(ps, new Map([["A", odd], ["B", odd]]));
    expect(teamStrength(["A", "B"], s)).toBe(Math.round(2 * (7.3 * 9 + 8.1 + 6.4)));
    expect(Number.isInteger(teamStrength(["A"], s))).toBe(true);
  });
});
