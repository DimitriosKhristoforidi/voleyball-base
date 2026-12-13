import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { identityService } from "./identityService";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("mock identityService", () => {
  it("pending for 3 s after start, then confirmed", async () => {
    const started = identityService.start("p1");
    await vi.advanceTimersByTimeAsync(200);
    const s = await started;
    if (s.result !== "ok") throw new Error("expected ok");
    expect(s.secret).toBe("mock-p1");
    const first = identityService.status(s.challenge, s.secret);
    await vi.advanceTimersByTimeAsync(200);
    expect((await first).status).toBe("pending");
    await vi.advanceTimersByTimeAsync(3000);
    const later = identityService.status(s.challenge, s.secret);
    await vi.advanceTimersByTimeAsync(200);
    expect(await later).toEqual({ status: "confirmed", player_id: "p1" });
  });

  it("no_telegram for a player without telegram", async () => {
    const r = identityService.start("p12");
    await vi.advanceTimersByTimeAsync(200);
    expect(await r).toEqual({ result: "no_telegram" });
  });

  it("check returns the player for a known mock secret, else null", async () => {
    const a = identityService.check("mock-p1");
    const b = identityService.check("mock-zzz");
    await vi.advanceTimersByTimeAsync(200);
    expect(await a).toBe("p1");
    expect(await b).toBeNull();
  });
});
