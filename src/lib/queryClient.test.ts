// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clearQueryCache, persistOptions, queryClient, QUERY_CACHE_KEY } from "./queryClient";

describe("queryClient", () => {
  it("signOut clears the cache", () => {
    queryClient.setQueryData(["game", "g1"], { id: "g1" });
    localStorage.setItem(QUERY_CACHE_KEY, "{}");
    clearQueryCache();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(localStorage.getItem(QUERY_CACHE_KEY)).toBeNull();
  });

  it("persist options use the build id", () => {
    expect(QUERY_CACHE_KEY).toBe("vb-query-cache");
    expect(persistOptions.buster).toBe(__BUILD_ID__);
    expect(persistOptions.maxAge).toBe(86_400_000);
  });
});
