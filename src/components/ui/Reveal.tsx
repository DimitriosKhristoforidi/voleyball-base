import { useState } from "react";

/**
 * True once data that was loading on this screen has arrived: use it to add
 * `anim-enter` / `anim-stagger`. A screen opened straight from the cache was
 * never loading, so it shows without animation (no flicker on every visit).
 */
export function useRevealAfterLoad(loading: boolean): boolean {
  const [wasLoading, setWasLoading] = useState(loading);
  if (loading && !wasLoading) setWasLoading(true);
  return wasLoading && !loading;
}
