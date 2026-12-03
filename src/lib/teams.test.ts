import { describe, expect, it } from "vitest";
import { computeAutoSplit } from "./teams";
import { PLAYER_ALL_SKILL_FIELDS, type ParticipantWithPlayer, type SkillValues } from "@/types/domain";

const all = (v: number) => Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, v])) as SkillValues;

function part(id: string, manual: number): ParticipantWithPlayer {
  return {
    id,
    player_id: `p-${id}`,
    status: "attended",
    team_id: null,
    player: { id: `p-${id}`, full_name: id, ...all(manual) },
  } as unknown as ParticipantWithPlayer;
}

describe("computeAutoSplit with effective skills", () => {
  it("balances by the passed skills, not the manual ones", () => {
    // Manual: A=1 (weak). Effective: A=5 (strong). B, C = 3.
    const ps = [part("A", 1), part("B", 3), part("C", 3)];
    const eff = new Map([["p-A", all(5)]]);
    const split = computeAutoSplit(ps, ["t1", "t2"], eff);
    const teamOf = (id: string) => split.find((s) => s.participantId === id)!.teamId;
    // Strongest (A, 55) alone; B and C (33 each) together on the other team.
    expect(teamOf("B")).toBe(teamOf("C"));
    expect(teamOf("A")).not.toBe(teamOf("B"));
  });

  it("falls back to manual skills without a map", () => {
    const ps = [part("A", 1), part("B", 3), part("C", 3)];
    const split = computeAutoSplit(ps, ["t1", "t2"]);
    const teamOf = (id: string) => split.find((s) => s.participantId === id)!.teamId;
    expect(teamOf("B")).not.toBe(teamOf("C"));
  });
});
