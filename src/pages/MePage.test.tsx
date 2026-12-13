// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import { PLAYER_ALL_SKILL_FIELDS, type PublicPlayer, type PublicPlayerStats, type SkillValues } from "@/types/domain";

const empty = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, null])) as SkillValues;
const stat = (id: string, full_name: string): PublicPlayerStats => ({
  id, full_name, positions: [], skills: empty, rating: null, peer_count: 0, source: "none",
  attended_90: 3, games_90: 5, games_total: 9,
});
const players = [stat("p2", "Бек"), stat("p1", "Аня"), stat("p3", "Вика")];
const full = (s: PublicPlayerStats): PublicPlayer => ({ ...s, recent: [], group_avg: empty });

const svc = vi.hoisted(() => ({ getStats: vi.fn(), getPlayer: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/publicStatsService", () => ({ publicStatsService: svc }));

const ident = vi.hoisted(() => ({ check: vi.fn(), forget: vi.fn() }));
vi.mock("@/services/identityService", () => ({ identityService: ident }));
vi.mock("@/components/identity/ConfirmIdentity", () => ({
  ConfirmIdentity: (p: {
    playerName: string;
    onConfirmed: (me: { playerId: string; secret: string }) => void;
    onNotMe: () => void;
    onNoTelegram?: () => void;
  }) => (
    <div>
      <p>Подтверди: {p.playerName}</p>
      <button onClick={() => p.onConfirmed({ playerId: "p1", secret: "sec-p1" })}>mock-confirm</button>
      <button onClick={p.onNoTelegram}>mock-no-telegram</button>
      <button onClick={p.onNotMe}>mock-not-me</button>
    </div>
  ),
}));

import MePage from "./MePage";

function open() {
  return renderWithQuery(
    <MemoryRouter>
      <MePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  svc.getStats.mockReset();
  svc.getPlayer.mockReset();
  ident.check.mockReset();
  ident.forget.mockReset();
  ident.check.mockImplementation(async (secret: string) => secret.replace("mock-", ""));
  ident.forget.mockResolvedValue(undefined);
  svc.getStats.mockResolvedValue({ players, group_avg: empty });
  svc.getPlayer.mockImplementation(async (id: string) => {
    const s = players.find((p) => p.id === id);
    return s ? full(s) : null;
  });
});
afterEach(cleanup);

describe("MePage", () => {
  it("a new device asks who you are and remembers the pick", async () => {
    open();
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    await screen.findByRole("button", { name: "Аня" });
    const anya = screen.getByRole("button", { name: "Аня" });
    const bek = screen.getByRole("button", { name: "Бек" });
    expect(anya.compareDocumentPosition(bek) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Аня" }));
    expect(await screen.findByText("Подтверди: Аня")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "mock-confirm" }));
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("vb-me")!)).toEqual({ playerId: "p1", secret: "sec-p1" });
  });

  it("«Кто ты?» says to pick and confirm in Telegram", async () => {
    open();
    expect(await screen.findByText("Выбери себя и подтверди в Telegram")).toBeTruthy();
  });

  it("an unconfirmed remembered player gets «Кто ты?» and is forgotten", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    ident.check.mockResolvedValue(null);
    open();
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });

  it("a network error on the check shows «Кто ты?» but keeps the device", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    ident.check.mockRejectedValue(new Error("offline"));
    open();
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).not.toBeNull();
  });

  it("confirming as another player withdraws the old secret on the server", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p2", secret: "mock-p2" }));
    ident.check.mockRejectedValue(new Error("offline"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Аня" }));
    fireEvent.click(await screen.findByRole("button", { name: "mock-confirm" }));
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    expect(ident.forget).toHaveBeenCalledWith("mock-p2");
    expect(JSON.parse(localStorage.getItem("vb-me")!)).toEqual({ playerId: "p1", secret: "sec-p1" });
  });

  it("confirming on a new device withdraws nothing", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Аня" }));
    fireEvent.click(await screen.findByRole("button", { name: "mock-confirm" }));
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    expect(ident.forget).not.toHaveBeenCalled();
  });

  it("no Telegram: the card without remembering, a banner, «Это не я» goes back", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Аня" }));
    fireEvent.click(await screen.findByRole("button", { name: "mock-no-telegram" }));
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    expect(screen.getByText("Чтобы запомнить тебя на этом устройстве, нужен Telegram")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(ident.forget).not.toHaveBeenCalled();
  });

  it("«Это не я» on the confirm step returns to the list", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Аня" }));
    fireEvent.click(await screen.findByRole("button", { name: "mock-not-me" }));
    expect(await screen.findByRole("button", { name: "Бек" })).toBeTruthy();
  });

  it("a remembered player sees their card; «Это не я» forgets them", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    open();
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
    expect(ident.forget).toHaveBeenCalledWith("mock-p1");
  });

  it("«Сравнить» and «Это не я» sit beside the name, not in a row of their own", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    open();
    const name = await screen.findByRole("heading", { name: "Аня" });
    const row = name.closest("[data-row='head']")!;
    expect(row.contains(screen.getByRole("button", { name: "Это не я" }))).toBe(true);
    expect(row.contains(screen.getByRole("link", { name: "Сравнить" }))).toBe(true);
  });

  it("a remembered player who is gone gets «Кто ты?» and is forgotten", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "gone", secret: "mock-gone" }));
    open();
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });

  it("search narrows the list", async () => {
    open();
    await screen.findByRole("button", { name: "Аня" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "бе" } });
    expect(screen.getByRole("button", { name: "Бек" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Аня" })).toBeNull();
  });

  it("a load error still lets you retry or say «Это не я»", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    svc.getPlayer.mockRejectedValueOnce(new Error("Нет сети"));
    open();
    expect(await screen.findByText("Нет сети")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
  });

  it("a load error: «Это не я» opens the list", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    svc.getPlayer.mockRejectedValueOnce(new Error("Нет сети"));
    open();
    await screen.findByText("Нет сети");
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });
});
