import type * as Real from "../services/identityService";
import { db, sleep, uid } from "./data";

const started = new Map<string, number>();
const PENDING_MS = 3000;

export const identityService: typeof Real.identityService = {
  async start(playerId) {
    await sleep();
    const p = db.players.find((x) => x.id === playerId);
    if (!p) return { result: "not_found" };
    if (!p.telegram_username && !p.telegram_user_id) return { result: "no_telegram" };
    const challenge = uid("ch");
    started.set(challenge, Date.now());
    return { result: "ok", challenge, secret: `mock-${playerId}` };
  },

  async status(challenge, secret) {
    await sleep();
    const at = started.get(challenge);
    if (at == null) return { status: "expired" };
    if (Date.now() - at < PENDING_MS) return { status: "pending" };
    return { status: "confirmed", player_id: secret.replace(/^mock-/, "") };
  },

  async check(secret) {
    await sleep();
    const id = secret.startsWith("mock-") ? secret.slice(5) : "";
    return db.players.some((p) => p.id === id) ? id : null;
  },

  async forget() {
    await sleep();
  },
};
