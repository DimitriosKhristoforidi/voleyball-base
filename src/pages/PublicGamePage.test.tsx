// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import type { PublicGameView } from "@/types/domain";

const svc = vi.hoisted(() => ({ getPublicView: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/gamesService", async (orig) => ({
  ...(await orig<typeof import("@/services/gamesService")>()),
  gamesService: svc,
}));

import PublicGamePage from "./PublicGamePage";
import { parsePublicGameView } from "@/services/gamesService";

const base: PublicGameView = {
  id: "g1", title: null, game_date: "2026-12-12", start_time: "20:00:00", end_time: "22:00:00",
  status: "planned", max_players: 14, venue: null,
  players: [{ full_name: "Аня", telegram_username: null }], reserve: [],
  teams: [
    { id: "t1", name: "Синие", color: "blue", players: [{ full_name: "Аня" }, { full_name: "Бек" }] },
    { id: "t2", name: "Белые", color: "amber", players: [{ full_name: "Вика" }] },
  ],
  rounds: [
    { id: "r1", team_a_id: "t1", team_b_id: "t2", score_a: 25, score_b: 21, status: "finished", started_at: "2026-12-12T14:00:00Z" },
    { id: "r2", team_a_id: "t1", team_b_id: "t2", score_a: 18, score_b: 15, status: "playing", started_at: "2026-12-12T14:30:00Z" },
  ],
  rating_open: true,
};

function open(game: PublicGameView) {
  svc.getPublicView.mockResolvedValue(game);
  return renderWithQuery(
    <MemoryRouter initialEntries={["/games/g1/view"]}>
      <Routes>
        <Route path="/games/:id/view" element={<PublicGamePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  svc.getPublicView.mockReset();
});
afterEach(cleanup);

describe("PublicGamePage", () => {
  it("shows the lineup, the teams of the evening and the rounds", async () => {
    open(base);
    expect(await screen.findByRole("heading", { name: "Состав" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Команды" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Партии" })).toBeTruthy();
    expect(screen.getByText("Бек")).toBeTruthy();
    expect(screen.getByText("25 : 21")).toBeTruthy();
  });

  it("the playing round shows its live score", async () => {
    open(base);
    expect(await screen.findByText("идёт")).toBeTruthy();
    expect(screen.getByText("18 : 15")).toBeTruthy();
  });

  it("offers rating while the window is open", async () => {
    open(base);
    const link = await screen.findByRole("link", { name: /Оценить игру/ });
    expect(link.getAttribute("href")).toBe("/games/g1/rate");
    cleanup();
    open({ ...base, rating_open: false });
    await screen.findByRole("heading", { name: "Состав" });
    expect(screen.queryByRole("link", { name: /Оценить игру/ })).toBeNull();
  });

  it("a cancelled game says so and offers no rating", async () => {
    open({ ...base, status: "cancelled", rating_open: false });
    expect(await screen.findByText("Игра отменена")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Оценить игру/ })).toBeNull();
  });

  it("hides teams and rounds when there are none", async () => {
    open({ ...base, teams: [], rounds: [] });
    await screen.findByRole("heading", { name: "Состав" });
    expect(screen.queryByRole("heading", { name: "Команды" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Партии" })).toBeNull();
  });
});

describe("PublicGamePage layout", () => {
  const venue = { name: "Кийизбаева 204а", address: "ул. Кийизбаевой, 204а", map_url: "https://2gis.kg/x" };

  it("rating sits in one row with the date", async () => {
    open(base);
    const link = await screen.findByRole("link", { name: "Оценить игру" });
    const date = screen.getByRole("heading", { level: 1 });
    expect(link.closest("[data-row='head']")?.contains(date)).toBe(true);
  });

  it("the venue is one line: name and address open the map", async () => {
    open({ ...base, venue });
    const link = await screen.findByRole("link", { name: /Кийизбаева 204а.*ул\. Кийизбаевой, 204а/ });
    expect(link.getAttribute("href")).toBe("https://2gis.kg/x");
    expect(screen.queryByText("Открыть на карте")).toBeNull();
  });

  it("a venue without a map is plain text", async () => {
    open({ ...base, venue: { ...venue, map_url: null } });
    expect(await screen.findByText("Кийизбаева 204а")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Кийизбаева/ })).toBeNull();
  });

  it("the playing round comes before the lineup", async () => {
    open(base);
    const live = await screen.findByText("идёт");
    const lineup = screen.getByRole("heading", { name: "Состав" });
    expect(live.compareDocumentPosition(lineup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("two columns on a computer: lineup left, rounds and teams right", async () => {
    open(base);
    const lineup = await screen.findByRole("heading", { name: "Состав" });
    const section = (name: string) => screen.getByRole("heading", { name }).closest("section")!;
    expect(lineup.closest("[data-layout='columns']")!.className).toContain("md:grid-cols-2");
    expect(section("Состав").className).toContain("md:col-start-1");
    expect(section("Партии").className).toContain("md:col-start-2");
    expect(section("Команды").className).toContain("md:col-start-2");
  });

  it("without rounds and teams the lineup keeps one column", async () => {
    open({ ...base, teams: [], rounds: [] });
    const lineup = await screen.findByRole("heading", { name: "Состав" });
    expect(lineup.closest("[data-layout]")!.className).not.toContain("md:grid-cols-2");
  });
});

describe("PublicGamePage without a time", () => {
  it("says «время уточняется», like the games tab", async () => {
    open({ ...base, start_time: null, end_time: null });
    expect(await screen.findByText("время уточняется")).toBeTruthy();
  });
});

describe("parsePublicGameView", () => {
  it("an answer without the new fields gives empty teams and rounds, rating closed", () => {
    const v = parsePublicGameView({ id: "g1", game_date: "2026-12-12", status: "planned", players: [], reserve: [] });
    expect(v).toMatchObject({ teams: [], rounds: [], rating_open: false });
  });
});
