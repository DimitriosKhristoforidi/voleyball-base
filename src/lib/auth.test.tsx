// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const auth = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => void),
  session: { user: { id: "u1" } } as unknown,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: auth.session } }),
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
        auth.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));

import { AuthProvider } from "./auth";
import { queryClient } from "./queryClient";

afterEach(() => {
  cleanup();
  auth.session = { user: { id: "u1" } };
});

describe("AuthProvider", () => {
  it("clears the cache when the session ends on its own", async () => {
    render(<AuthProvider>x</AuthProvider>);
    queryClient.setQueryData(["players", "all"], [{ id: "p1" }]);
    await act(async () => auth.listener?.("SIGNED_OUT", null));
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("clears the cache when another admin signs in", async () => {
    render(<AuthProvider>x</AuthProvider>);
    await act(async () => auth.listener?.("SIGNED_IN", { user: { id: "u1" } }));
    queryClient.setQueryData(["players", "all"], [{ id: "p1" }]);
    await act(async () => auth.listener?.("TOKEN_REFRESHED", { user: { id: "u1" } }));
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
    await act(async () => auth.listener?.("SIGNED_IN", { user: { id: "u2" } }));
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("drops admin data but keeps public pages when opened without a session", async () => {
    auth.session = null;
    queryClient.setQueryData(["players", "all"], [{ id: "p1" }]);
    queryClient.setQueryData(["public", "stats"], { players: [] });
    render(<AuthProvider>x</AuthProvider>);
    await act(async () => {});
    expect(queryClient.getQueryData(["players", "all"])).toBeUndefined();
    expect(queryClient.getQueryData(["public", "stats"])).toBeDefined();
  });
});
