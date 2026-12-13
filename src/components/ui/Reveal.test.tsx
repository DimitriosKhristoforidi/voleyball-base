// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRevealAfterLoad } from "./Reveal";

describe("useRevealAfterLoad", () => {
  it("is true once data that was loading has arrived", () => {
    const { result, rerender } = renderHook(({ loading }) => useRevealAfterLoad(loading), {
      initialProps: { loading: true },
    });
    expect(result.current).toBe(false);
    rerender({ loading: false });
    expect(result.current).toBe(true);
  });

  it("stays false for a screen opened from the cache", () => {
    const { result, rerender } = renderHook(({ loading }) => useRevealAfterLoad(loading), {
      initialProps: { loading: false },
    });
    expect(result.current).toBe(false);
    rerender({ loading: false });
    expect(result.current).toBe(false);
  });
});
