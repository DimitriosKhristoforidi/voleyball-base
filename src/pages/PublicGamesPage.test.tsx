// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import type { PublicGameCard, PublicGamesList } from "@/types/domain";

const svc = vi.hoisted(() => ({ getPublicList: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/gamesService", () => ({ gamesService: svc }));

import PublicGamesPage from "./PublicGamesPage";

const card = (over: Partial<PublicGameCard>): PublicGameCard => ({
  id: "g1", title: null, game_date: "2026-12-12", start_time: "20:00:00", end_time: "22:00:00",
  status: "planned", venue_name: "СК «Динамо»", going: 4, max_players: 14, playing: null, ...over,
});

function open(list: PublicGamesList | Error) {
  if (list instanceof Error) svc.getPublicList.mockImplementation(async () => { throw list; });
  else svc.getPublicList.mockResolvedValue(list);
  return renderWithQuery(
    <MemoryRouter>
      <PublicGamesPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  svc.getPublicList.mockReset();
});
afterEach(cleanup);

describe("PublicGamesPage", () => {
  it("lists upcoming and past games with what is going on", async () => {
    open({
      upcoming: [
        card({ playing: { team_a: "Синие", team_b: "Белые", score_a: 18, score_b: 15 } }),
        card({ id: "g2", game_date: "2026-12-14", start_time: null, end_time: null, max_players: null, going: 7 }),
        card({ id: "g3", game_date: "2026-12-15", status: "cancelled" }),
      ],
      past: [card({ id: "g0", game_date: "2026-12-10" })],
    });
    expect(await screen.findByText("Ближайшие")).toBeTruthy();
    expect(screen.getByText("Прошедшие")).toBeTruthy();
    expect(screen.getByText("идут 4 из 14")).toBeTruthy();
    expect(screen.getByText("играли 4")).toBeTruthy(); // past game
    expect(screen.queryByText("идут 4 из 14 · отменена")).toBeNull();
    expect(screen.getByText("идут 7")).toBeTruthy();
    expect(screen.getByText("идёт партия 18:15")).toBeTruthy();
    expect(screen.getByText(/время уточняется/)).toBeTruthy();
    expect(screen.getByText("отменена")).toBeTruthy();
    expect(screen.getAllByRole("link")[0].getAttribute("href")).toBe("/games/g1/view");
  });

  it("cards go two in a row on a computer", async () => {
    open({ upcoming: [card({}), card({ id: "g2" })], past: [] });
    const link = (await screen.findAllByRole("link"))[0];
    expect(link.parentElement!.className).toContain("md:grid-cols-2");
  });

  it("says when there are no upcoming games and hides an empty past", async () => {
    open({ upcoming: [], past: [] });
    expect(await screen.findByText("Ближайших игр пока нет")).toBeTruthy();
    expect(screen.queryByText("Прошедшие")).toBeNull();
  });

  it("shows the error when nothing loaded", async () => {
    open(new Error("Нет сети"));
    expect(await screen.findByText("Нет сети")).toBeTruthy();
  });
});
