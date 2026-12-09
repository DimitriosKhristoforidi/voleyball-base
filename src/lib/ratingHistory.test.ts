import { describe, expect, it } from "vitest";
import { ratingDomain } from "./ratingHistory";

describe("ratingDomain", () => {
  it("pads whole numbers around the data", () => {
    expect(ratingDomain([6.4, 7.8])).toEqual([5, 9]);
  });
  it("stays inside 1..10", () => {
    expect(ratingDomain([9.6, 10])).toEqual([8, 10]);
    expect(ratingDomain([1, 1.2])).toEqual([1, 3]);
  });
});
