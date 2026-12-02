/* Fake Supabase client for mock mode: only the auth surface the app uses. */
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const noSession =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("nosession");

let session: Session | null = noSession
  ? null
  : ({
      access_token: "mock",
      refresh_token: "mock",
      expires_in: 3600,
      token_type: "bearer",
      user: { id: "mock-user", email: "demo@local" },
    } as unknown as Session);

type Listener = (event: string, s: Session | null) => void;
const listeners = new Set<Listener>();

const auth = {
  async getSession() {
    return { data: { session }, error: null };
  },
  onAuthStateChange(cb: Listener) {
    listeners.add(cb);
    return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
  },
  async signInWithPassword({ email }: { email: string; password: string }) {
    session = {
      access_token: "mock",
      user: { id: "mock-user", email },
    } as unknown as Session;
    listeners.forEach((l) => l("SIGNED_IN", session));
    return { data: { session }, error: null };
  },
  async signOut() {
    session = null;
    listeners.forEach((l) => l("SIGNED_OUT", null));
    return { error: null };
  },
};

export const supabase = { auth } as unknown as SupabaseClient<Database>;
