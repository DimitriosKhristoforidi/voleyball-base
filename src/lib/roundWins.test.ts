import { describe, expect, it } from "vitest";
import { roundWins, roundWinsLine } from "./roundWins";

const r = (a: string, b: string, sa: number, sb: number, status = "finished") => ({
  status, team_a_id: a, team_b_id: b, score_a: sa, score_b: sb,
});

describe("roundWins", () => {
  it("counts wins of every team, most first, the playing round aside", () => {
    const rounds = [r("A", "B", 25, 21), r("A", "B", 18, 25), r("B", "A", 25, 23), r("A", "B", 3, 1, "playing")];
    expect(roundWins(rounds)).toEqual([{ team_id: "B", wins: 2 }, { team_id: "A", wins: 1 }]);
    expect(roundWinsLine(rounds, (id) => (id === "A" ? "Синие" : "Жёлтые"))).toBe("Жёлтые 2 · Синие 1");
  });
  it("says nothing for a single round", () => {
    expect(roundWinsLine([r("A", "B", 25, 21)], (id) => id)).toBeNull();
  });
});
