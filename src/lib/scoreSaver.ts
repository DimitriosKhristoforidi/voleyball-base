/**
 * Saves the scoreboard score: the device copy at once, the server after a
 * short pause (only the latest score), retrying while the network is down.
 */

/** stopped: the server refused for good (see `isFinal`); nothing more is sent. */
export type SaveStatus = "saved" | "saving" | "offline" | "stopped";

type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const key = (roundId: string) => `vb-board-score:${roundId}`;

function defaultStorage(): KeyStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readLocalScore(
  roundId: string,
  storage: KeyStore | null = defaultStorage(),
): { a: number; b: number; at: string } | null {
  try {
    const raw = storage?.getItem(key(roundId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { a?: unknown; b?: unknown; at?: unknown };
    if (typeof v.a !== "number" || typeof v.b !== "number" || typeof v.at !== "string") return null;
    return { a: v.a, b: v.b, at: v.at };
  } catch {
    return null;
  }
}

export function writeLocalScore(roundId: string, a: number, b: number, storage: KeyStore | null = defaultStorage()) {
  try {
    storage?.setItem(key(roundId), JSON.stringify({ a, b, at: new Date().toISOString() }));
  } catch {
    // Private mode or full storage: the server copy still goes out.
  }
}

export function clearLocalScore(roundId: string, storage: KeyStore | null = defaultStorage()) {
  try {
    storage?.removeItem(key(roundId));
  } catch {
    // ignore
  }
}

export function createScoreSaver(opts: {
  roundId: string;
  save: (a: number, b: number) => Promise<void>;
  storage?: KeyStore;
  delayMs?: number;
  retryMs?: number;
  onStatus: (s: SaveStatus) => void;
  /** An error no retry will fix: stop sending, keep the device copy. */
  isFinal?: (err: unknown) => boolean;
}) {
  const { roundId, save, onStatus } = opts;
  const storage = opts.storage ?? defaultStorage();
  const delayMs = opts.delayMs ?? 400;
  const retryMs = opts.retryMs ?? 3000;

  let pending: [number, number] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let disposed = false;
  let stopped = false;

  function schedule(ms: number) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void send();
    }, ms);
  }

  async function send(): Promise<void> {
    if (disposed || stopped || !pending) return;
    if (inFlight) {
      await inFlight;
      return send();
    }
    const [a, b] = pending;
    pending = null;
    onStatus("saving");
    inFlight = save(a, b)
      .then(() => {
        if (!disposed && !pending) onStatus("saved");
      })
      .catch((err: unknown) => {
        if (disposed) return;
        if (opts.isFinal?.(err)) {
          stopped = true;
          pending = null;
          onStatus("stopped");
          return;
        }
        // Keep the newest score: a later push wins over the failed one.
        if (!pending) pending = [a, b];
        onStatus("offline");
        schedule(retryMs);
      })
      .finally(() => {
        inFlight = null;
      });
    await inFlight;
  }

  return {
    push(a: number, b: number) {
      if (disposed) return;
      writeLocalScore(roundId, a, b, storage);
      if (stopped) return;
      pending = [a, b];
      schedule(delayMs);
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (inFlight) await inFlight;
      await send();
    },
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
