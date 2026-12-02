import { describe, expect, it } from "vitest";
import { GRID_MINUTES, QUICK_TIMES, hourOptions, minuteOptions, normalizeTime } from "./timeField";

describe("normalizeTime", () => {
  it("drops seconds", () => expect(normalizeTime("20:00:00")).toBe("20:00"));
  it("keeps HH:MM", () => expect(normalizeTime("07:45")).toBe("07:45"));
  it("empty for null", () => expect(normalizeTime(null)).toBe(""));
  it("empty for garbage", () => expect(normalizeTime("25:99")).toBe(""));
});

describe("minuteOptions", () => {
  it("adds an off-grid minute in order", () =>
    expect(minuteOptions("20:10")).toEqual(["00", "10", "15", "30", "45"]));
  it("returns the grid for on-grid values", () => expect(minuteOptions("20:15")).toEqual(GRID_MINUTES));
  it("returns the grid for empty", () => expect(minuteOptions("")).toEqual(GRID_MINUTES));
});

describe("hourOptions / QUICK_TIMES", () => {
  it("has 24 hours from 00", () => {
    expect(hourOptions()).toHaveLength(24);
    expect(hourOptions()[0]).toBe("00");
  });
  it("quick times are the spec list", () =>
    expect(QUICK_TIMES).toEqual(["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"]));
});
