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
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("vb-me")!).playerId).toBe("p1");
  });

  it("a remembered player sees their card; «Это не я» forgets them", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "p1", secret: "mock-p1" }));
    open();
    expect(await screen.findByRole("heading", { name: "Аня" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Кто ты?")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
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
