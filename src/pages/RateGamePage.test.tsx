// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PLAYER_ALL_SKILL_FIELDS, type DeviceMe, type RatingSession, type SkillScores } from "@/types/domain";
import { RatingError } from "@/services/ratingErrors";

const skills = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 5])) as SkillScores;
const session: RatingSession = {
  game: { id: "g1", game_date: "2026-12-09", start_time: "20:00", end_time: "22:00", status: "completed", venue_name: null },
  window: "open",
  players: [
    { id: "a", full_name: "Алексей Ким", already_rated: true, has_skills: false, skills },
    { id: "b", full_name: "Марина Ли", already_rated: false, has_skills: false, skills },
    { id: "c", full_name: "Олег Пак", already_rated: false, has_skills: false, skills },
  ],
};

const submit = vi.fn<(gameId: string, secret: string, ratings: unknown[]) => Promise<void>>();
vi.mock("@/services/ratingsService", () => ({
  ratingsService: {
    getSession: () => Promise.resolve(session),
    submit: (...args: [string, string, unknown[]]) => submit(...args),
  },
}));

const check = vi.fn<(secret: string) => Promise<string | null>>();
const forget = vi.fn<(secret: string) => Promise<void>>();
vi.mock("@/services/identityService", () => ({
  identityService: {
    check: (s: string) => check(s),
    forget: (s: string) => forget(s),
    start: () => Promise.reject(new Error("not in tests")),
    status: () => Promise.reject(new Error("not in tests")),
  },
}));

// The confirm UI itself is tested in ConfirmIdentity.test.tsx; here it is a stub with two buttons.
vi.mock("@/components/identity/ConfirmIdentity", () => ({
  ConfirmIdentity: ({
    playerName,
    playerId,
    onConfirmed,
    onNotMe,
  }: {
    playerName: string;
    playerId: string;
    onConfirmed: (me: DeviceMe) => void;
    onNotMe: () => void;
  }) => (
    <div>
      <p>Подтверди: {playerName}</p>
      <button onClick={() => onConfirmed({ playerId, secret: `secret-${playerId}` })}>stub-confirm</button>
      <button onClick={onNotMe}>stub-not-me</button>
    </div>
  ),
}));

const renderPage = async () => {
  const { default: RateGamePage } = await import("./RateGamePage");
  render(
    <MemoryRouter initialEntries={["/games/g1/rate"]}>
      <Routes>
        <Route path="/games/:id/rate" element={<RateGamePage />} />
      </Routes>
    </MemoryRouter>,
  );
};

const DRAFT_KEY = "vb-rate-draft:v2:g1";
const savedMe = (playerId: string, secret = `secret-${playerId}`) =>
  localStorage.setItem("vb-me", JSON.stringify({ playerId, secret }));

beforeEach(() => {
  localStorage.clear();
  submit.mockReset().mockResolvedValue(undefined);
  check.mockReset().mockResolvedValue(null);
  forget.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("RateGamePage: remembered device", () => {
  it("a confirmed player who already rated sees «Ты уже оценил», «Это не я» opens the full list and forgets the token", async () => {
    savedMe("a");
    check.mockResolvedValue("a");
    await renderPage();
    expect(await screen.findByText("Ты уже оценил эту игру")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Марина Ли")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
    expect(forget).toHaveBeenCalledWith("secret-a");
  });

  it("a confirmed player who has not rated sees only their own name and goes straight to the cards", async () => {
    savedMe("b");
    check.mockResolvedValue("b");
    await renderPage();
    expect(await screen.findByText("Марина Ли")).toBeTruthy();
    expect(screen.queryByText("Алексей Ким")).toBeNull();
    fireEvent.click(screen.getByText("Марина Ли"));
    expect(await screen.findByText(/Игрок 1 из/)).toBeTruthy();
    expect(check).toHaveBeenCalledWith("secret-b");
  });

  it("check → null: the device memory is cleared and the full list is shown", async () => {
    savedMe("b");
    check.mockResolvedValue(null);
    await renderPage();
    expect(await screen.findByText("Олег Пак")).toBeTruthy();
    expect(screen.getByText("Марина Ли")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });

  it("check → another player: the device memory is cleared", async () => {
    savedMe("b");
    check.mockResolvedValue("c");
    await renderPage();
    expect(await screen.findByText("Олег Пак")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });

  it("check fails with a network error: unconfirmed for now, but the device memory is kept", async () => {
    savedMe("b");
    check.mockRejectedValue(new Error("network"));
    await renderPage();
    expect(await screen.findByText("Олег Пак")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).not.toBeNull();
    fireEvent.click(screen.getByText("Марина Ли"));
    expect(await screen.findByText("Подтверди: Марина Ли")).toBeTruthy();
  });
});

describe("RateGamePage: Telegram confirmation", () => {
  it("unconfirmed device: picking yourself asks to confirm, then the cards open", async () => {
    await renderPage();
    fireEvent.click(await screen.findByText("Марина Ли"));
    expect(await screen.findByText("Подтверди: Марина Ли")).toBeTruthy();
    expect(screen.queryByText(/Игрок 1 из/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "stub-confirm" }));
    expect(await screen.findByText(/Игрок 1 из/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("vb-me")!)).toEqual({ playerId: "b", secret: "secret-b" });
  });

  it("confirming as another player withdraws the old secret on the server", async () => {
    savedMe("c", "secret-old-c");
    check.mockRejectedValue(new Error("network"));
    await renderPage();
    fireEvent.click(await screen.findByText("Марина Ли"));
    fireEvent.click(await screen.findByRole("button", { name: "stub-confirm" }));
    expect(await screen.findByText(/Игрок 1 из/)).toBeTruthy();
    expect(forget).toHaveBeenCalledWith("secret-old-c");
    expect(JSON.parse(localStorage.getItem("vb-me")!)).toEqual({ playerId: "b", secret: "secret-b" });
  });

  it("confirming on a new device withdraws nothing", async () => {
    await renderPage();
    fireEvent.click(await screen.findByText("Марина Ли"));
    fireEvent.click(await screen.findByRole("button", { name: "stub-confirm" }));
    expect(await screen.findByText(/Игрок 1 из/)).toBeTruthy();
    expect(forget).not.toHaveBeenCalled();
  });

  it("«Это не я» on the confirm step goes back to the full list", async () => {
    await renderPage();
    fireEvent.click(await screen.findByText("Марина Ли"));
    fireEvent.click(await screen.findByRole("button", { name: "stub-not-me" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(screen.getByText("Олег Пак")).toBeTruthy();
    expect(screen.getByText("Марина Ли")).toBeTruthy();
  });

  it("a saved draft on an unconfirmed device asks to confirm, then reopens the same card with the same scores", async () => {
    const changed = { ...skills, skill_serve: 9 };
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ raterId: "b", index: 1, scores: { a: "skip" }, edits: { c: changed } }),
    );
    await renderPage();
    expect(await screen.findByText("Подтверди: Марина Ли")).toBeTruthy();
    expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "stub-confirm" }));
    expect(await screen.findByText("Игрок 2 из 2")).toBeTruthy();
    expect(screen.getByText("Олег Пак")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).edits.c.skill_serve).toBe(9);
  });

  it("«Это не я» while confirming a draft's rater drops that draft", async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ raterId: "b", index: 0, scores: {} }));
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "stub-not-me" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("a saved draft on a device confirmed for the same player opens the card directly", async () => {
    savedMe("b");
    check.mockResolvedValue("b");
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ raterId: "b", index: 1, scores: { a: "skip" } }));
    await renderPage();
    expect(await screen.findByText("Игрок 2 из 2")).toBeTruthy();
  });
});

describe("RateGamePage: sending", () => {
  async function toSummary() {
    savedMe("b", "the-secret");
    check.mockResolvedValue("b");
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ raterId: "b", index: 1, scores: { a: "skip" } }));
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Дальше/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Отправить/ }));
  }

  it("submits with the device secret, not the player id", async () => {
    await toSummary();
    expect(await screen.findByText("Спасибо!")).toBeTruthy();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0]).toBe("g1");
    expect(submit.mock.calls[0][1]).toBe("the-secret");
  });

  it("invalid_identity: forgets the device, asks to confirm again, the draft stays", async () => {
    submit.mockRejectedValue(new RatingError("invalid_identity"));
    await toSummary();
    expect(await screen.findByText("Подтверди: Марина Ли")).toBeTruthy();
    expect(screen.getByText("Подтверди ещё раз, что это ты")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY)!);
    expect(draft.raterId).toBe("b");
    expect(draft.scores.c).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "stub-confirm" }));
    fireEvent.click(await screen.findByRole("button", { name: /Отправить/ }));
    await waitFor(() => expect(submit).toHaveBeenLastCalledWith("g1", "secret-b", expect.anything()));
  });

  it("update_required: asks to reload the page", async () => {
    submit.mockRejectedValue(new RatingError("update_required"));
    await toSummary();
    expect(await screen.findByText("Обнови страницу — сайт обновился")).toBeTruthy();
  });
});
