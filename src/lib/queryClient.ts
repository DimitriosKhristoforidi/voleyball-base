import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";

export const QUERY_CACHE_KEY = "vb-query-cache";
const DAY = 86_400_000;

/** One cache for the whole app: screens open from it and refresh in the background. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: DAY,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The cache survives a page reload, but never a new build or a sign-out. */
export const persistOptions = {
  persister: createSyncStoragePersister({ storage: safeStorage(), key: QUERY_CACHE_KEY }),
  maxAge: DAY,
  buster: __BUILD_ID__,
};

/** Called on sign-out: admin data must not stay on a shared phone. */
export function clearQueryCache(): void {
  queryClient.clear();
  try {
    safeStorage()?.removeItem(QUERY_CACHE_KEY);
  } catch {
    /* storage blocked: nothing to remove */
  }
}

/** Opened without a session: admin data goes, public pages keep their cache. */
export function clearAdminCache(): void {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "public" });
}
