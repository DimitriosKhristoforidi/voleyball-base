// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cacheStorageFor, clearQueryCache, persistOptions, queryClient, QUERY_CACHE_KEY } from "./queryClient";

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

describe("cacheStorageFor", () => {
  it("keeps no cache across reloads in mock mode: the fake data starts over each time", () => {
    const storage = {} as Storage;
    expect(cacheStorageFor("mock", storage)).toBeUndefined();
  });
  it("keeps the cache in the real app", () => {
    const storage = {} as Storage;
    expect(cacheStorageFor("production", storage)).toBe(storage);
    expect(cacheStorageFor("development", storage)).toBe(storage);
  });
});
