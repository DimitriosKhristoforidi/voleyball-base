import { useCallback, useEffect, useRef, useState } from "react";
import { botConfirmLink } from "@/lib/identity";
import { identityService } from "@/services/identityService";
import type { DeviceMe, IdentityStart } from "@/types/domain";

export type ConfirmState =
  | { kind: "starting" }
  | { kind: "no_telegram" }
  | { kind: "too_many" }
  | {
      kind: "waiting";
      link: string | null;
      rejected?: { reason: "not_yours" | "linked_to_other"; otherName?: string };
    }
  | { kind: "declined" }
  | { kind: "expired" }
  | { kind: "error"; message: string };

const POLL_MS = 2000;

/** Starts a confirmation via the Telegram bot and polls until it is confirmed, declined or expired. */
export function useIdentityConfirm(
  playerId: string,
  onConfirmed: (me: DeviceMe) => void,
): { state: ConfirmState; retry: () => void } {
  const [state, setState] = useState<ConfirmState>({ kind: "starting" });
  const [attempt, setAttempt] = useState(0);
  const onConfirmedRef = useRef(onConfirmed);
  onConfirmedRef.current = onConfirmed;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let onVisible: (() => void) | undefined;
    setState({ kind: "starting" });

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      if (onVisible) document.removeEventListener("visibilitychange", onVisible);
      onVisible = undefined;
    };

    const run = async () => {
      if (botConfirmLink("x") === null) {
        // bot is not configured: no link can be shown, so do not create challenges
        setState({ kind: "waiting", link: null });
        return;
      }
      let started: IdentityStart;
      try {
        started = await identityService.start(playerId);
      } catch {
        if (!cancelled) setState({ kind: "error", message: "Не удалось связаться с сервером" });
        return;
      }
      if (cancelled) return;
      if (started.result !== "ok") {
        if (started.result === "not_found") setState({ kind: "error", message: "Игрок не найден" });
        else setState({ kind: started.result });
        return;
      }

      const { challenge, secret } = started;
      setState({ kind: "waiting", link: botConfirmLink(challenge) });

      let inFlight = false;
      const poll = async () => {
        if (inFlight || cancelled) return;
        inFlight = true;
        try {
          const s = await identityService.status(challenge, secret);
          if (cancelled) return;
          if (s.status === "confirmed") {
            stop();
            onConfirmedRef.current({ playerId, secret });
          } else if (s.status === "declined" || s.status === "expired") {
            stop();
            setState({ kind: s.status });
          } else {
            const link = botConfirmLink(challenge);
            setState({
              kind: "waiting",
              link,
              rejected: s.reject_reason ? { reason: s.reject_reason, otherName: s.other_player_name } : undefined,
            });
          }
        } catch {
          // network hiccup: keep polling silently
        } finally {
          inFlight = false;
        }
      };

      timer = setInterval(poll, POLL_MS);
      onVisible = () => {
        if (document.visibilityState === "visible") void poll();
      };
      document.addEventListener("visibilitychange", onVisible);
    };

    void run();
    return () => {
      cancelled = true;
      stop();
    };
  }, [playerId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}
