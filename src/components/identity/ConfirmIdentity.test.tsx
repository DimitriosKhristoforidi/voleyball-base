// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { identityService } from "@/services/identityService";
import { ConfirmIdentity } from "./ConfirmIdentity";

vi.mock("@/services/identityService", () => ({
  identityService: { start: vi.fn(), status: vi.fn(), check: vi.fn(), forget: vi.fn() },
}));

const start = vi.mocked(identityService.start);
const status = vi.mocked(identityService.status);

function setup(extra: { onNoTelegram?: () => void } = {}) {
  const onConfirmed = vi.fn();
  const onNotMe = vi.fn();
  render(
    <ConfirmIdentity playerName="Аня Петрова" playerId="p1" onConfirmed={onConfirmed} onNotMe={onNotMe} {...extra} />,
  );
  return { onConfirmed, onNotMe };
}

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(2000); });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubEnv("VITE_TELEGRAM_BOT_USERNAME", "vb_bot");
  start.mockResolvedValue({ result: "ok", challenge: "ch1", secret: "s" });
  status.mockResolvedValue({ status: "pending" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("ConfirmIdentity", () => {
  it("shows the Telegram link and confirms", async () => {
    const { onConfirmed } = setup();
    await flush();
    const link = screen.getByRole("link", { name: /Подтвердить в Telegram/ });
    expect(link.getAttribute("href")).toBe("https://t.me/vb_bot?start=me_ch1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("Жду подтверждения…")).toBeTruthy();
    status.mockResolvedValue({ status: "confirmed", player_id: "p1" });
    await tick();
    expect(onConfirmed).toHaveBeenCalledWith({ playerId: "p1", secret: "s" });
    await tick();
    expect(status).toHaveBeenCalledTimes(1);
  });

  it("not_yours shows banner and keeps polling", async () => {
    setup();
    await flush();
    status.mockResolvedValue({ status: "pending", reject_reason: "not_yours" });
    await tick();
    expect(screen.getByText("Этот Telegram не связан с Аня Петрова")).toBeTruthy();
    await tick();
    expect(status).toHaveBeenCalledTimes(2);
  });

  it("linked_to_other names the other player", async () => {
    setup();
    await flush();
    status.mockResolvedValue({ status: "pending", reject_reason: "linked_to_other", other_player_name: "Боря" });
    await tick();
    expect(screen.getByText("Твой Telegram привязан к игроку Боря")).toBeTruthy();
  });

  it("ignores network errors while polling", async () => {
    const { onConfirmed } = setup();
    await flush();
    status.mockRejectedValueOnce(new Error("net"));
    await tick();
    expect(screen.queryByRole("alert")).toBeNull();
    status.mockResolvedValue({ status: "confirmed", player_id: "p1" });
    await tick();
    expect(onConfirmed).toHaveBeenCalled();
  });

  it("checks status right away when the page becomes visible", async () => {
    setup();
    await flush();
    expect(status).not.toHaveBeenCalled();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(status).toHaveBeenCalledTimes(1);
  });

  it("without bot username shows unavailable text and no link", async () => {
    vi.stubEnv("VITE_TELEGRAM_BOT_USERNAME", "");
    setup();
    await flush();
    expect(screen.getByText("Подтверждение временно недоступно")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(start).not.toHaveBeenCalled();
    await tick();
    expect(status).not.toHaveBeenCalled();
  });

  it("no_telegram calls onNoTelegram", async () => {
    start.mockResolvedValue({ result: "no_telegram" });
    const onNoTelegram = vi.fn();
    setup({ onNoTelegram });
    await flush();
    expect(onNoTelegram).toHaveBeenCalled();
  });

  it("no_telegram without handler shows text", async () => {
    start.mockResolvedValue({ result: "no_telegram" });
    setup();
    await flush();
    expect(screen.getByText(/Этот профиль не связан с Telegram/)).toBeTruthy();
  });

  it("declined offers retry that starts again", async () => {
    setup();
    await flush();
    status.mockResolvedValue({ status: "declined" });
    await tick();
    expect(screen.getByText("Вход отменён в Telegram")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Попробовать снова" }));
    await flush();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("not_found shows error and Это не я works", async () => {
    start.mockResolvedValue({ result: "not_found" });
    const { onNotMe } = setup();
    await flush();
    expect(screen.getByText("Игрок не найден")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(onNotMe).toHaveBeenCalled();
  });

  it("stops polling on unmount", async () => {
    const { unmount } = render(<ConfirmIdentity playerName="А" playerId="p1" onConfirmed={vi.fn()} onNotMe={vi.fn()} />);
    await flush();
    unmount();
    await tick();
    expect(status).not.toHaveBeenCalled();
  });

  it("linked_to_other without a name uses a generic text", async () => {
    setup();
    await flush();
    status.mockResolvedValue({ status: "pending", reject_reason: "linked_to_other" });
    await tick();
    expect(screen.getByText("Твой Telegram привязан к другому игроку")).toBeTruthy();
  });

  it("onNoTelegram fires once even if the parent re-renders with a new callback", async () => {
    start.mockResolvedValue({ result: "no_telegram" });
    const calls = vi.fn();
    const props = { playerName: "А", playerId: "p1", onConfirmed: vi.fn(), onNotMe: vi.fn() };
    const { rerender } = render(<ConfirmIdentity {...props} onNoTelegram={() => calls()} />);
    await flush();
    rerender(<ConfirmIdentity {...props} onNoTelegram={() => calls()} />);
    rerender(<ConfirmIdentity {...props} onNoTelegram={() => calls()} />);
    await flush();
    expect(calls).toHaveBeenCalledTimes(1);
  });

  describe("resume after reload", () => {
    const PENDING = "vb-identity-pending";
    const pending = (extra: Partial<{ playerId: string; startedAt: number }> = {}) =>
      localStorage.setItem(
        PENDING,
        JSON.stringify({ playerId: "p1", challenge: "old", secret: "old-s", startedAt: Date.now() - 60_000, ...extra }),
      );

    it("saves the started challenge", async () => {
      setup();
      await flush();
      expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ playerId: "p1", challenge: "ch1", secret: "s" });
    });

    it("a fresh entry for the same player resumes polling without start", async () => {
      pending();
      const { onConfirmed } = setup();
      await flush();
      expect(start).not.toHaveBeenCalled();
      expect(screen.getByRole("link", { name: /Подтвердить в Telegram/ }).getAttribute("href")).toBe(
        "https://t.me/vb_bot?start=me_old",
      );
      status.mockResolvedValue({ status: "confirmed", player_id: "p1" });
      await tick();
      expect(status).toHaveBeenCalledWith("old", "old-s");
      expect(onConfirmed).toHaveBeenCalledWith({ playerId: "p1", secret: "old-s" });
    });

    it("an entry older than 10 minutes is ignored and start is called", async () => {
      pending({ startedAt: Date.now() - 11 * 60_000 });
      setup();
      await flush();
      expect(start).toHaveBeenCalledWith("p1");
      expect(JSON.parse(localStorage.getItem(PENDING)!).challenge).toBe("ch1");
    });

    it("an entry for another player is replaced", async () => {
      pending({ playerId: "p2" });
      setup();
      await flush();
      expect(start).toHaveBeenCalledWith("p1");
      expect(JSON.parse(localStorage.getItem(PENDING)!).playerId).toBe("p1");
    });

    it("is cleared after confirmed", async () => {
      setup();
      await flush();
      status.mockResolvedValue({ status: "confirmed", player_id: "p1" });
      await tick();
      expect(localStorage.getItem(PENDING)).toBeNull();
    });

    it("is cleared after declined and expired", async () => {
      setup();
      await flush();
      status.mockResolvedValue({ status: "declined" });
      await tick();
      expect(localStorage.getItem(PENDING)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Попробовать снова" }));
      await flush();
      expect(localStorage.getItem(PENDING)).not.toBeNull();
      status.mockResolvedValue({ status: "expired" });
      await tick();
      expect(localStorage.getItem(PENDING)).toBeNull();
    });

    it("is cleared on «Это не я»", async () => {
      const { onNotMe } = setup();
      await flush();
      fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
      expect(onNotMe).toHaveBeenCalled();
      expect(localStorage.getItem(PENDING)).toBeNull();
    });
  });
});
