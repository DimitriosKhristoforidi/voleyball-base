import { describe, expect, it } from "vitest";
import { playersCount, plural } from "./plural";

describe("plural", () => {
  it("picks the Russian form", () => {
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, "a", "b", "c")).join("")).toBe("abcccabcc");
  });
  it("formats players", () => {
    expect(playersCount(1)).toBe("1 игрок");
    expect(playersCount(3)).toBe("3 игрока");
    expect(playersCount(11)).toBe("11 игроков");
    expect(playersCount(21)).toBe("21 игрок");
  });
});
