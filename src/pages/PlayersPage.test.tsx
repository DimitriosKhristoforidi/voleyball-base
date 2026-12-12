// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import PlayersPage from "./PlayersPage";

const list = vi.hoisted(() =>
  vi.fn(() =>
    Promise.resolve([
      { id: "p1", full_name: "Аня", is_active: true, pending_review: false },
    ]),
  ),
);

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/playersService", () => ({
  playersService: {
    list,
    listEffectiveSkills: () => Promise.resolve([]),
  },
}));

afterEach(cleanup);

describe("PlayersPage", () => {
  it("links to the public player stats", async () => {
    renderWithQuery(
      <MemoryRouter>
        <PlayersPage />
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: "Статистика игроков" });
    expect(link.getAttribute("href")).toBe("/stats");
  });

  it("opens from cache without a request", async () => {
    list.mockClear();
    const first = renderWithQuery(
      <MemoryRouter>
        <PlayersPage />
      </MemoryRouter>,
    );
    await screen.findByText("Аня");
    first.unmount();
    renderWithQuery(
      <MemoryRouter>
        <PlayersPage />
      </MemoryRouter>,
      first.client,
    );
    // Shown at once, before any new answer could arrive.
    expect(screen.getByText("Аня")).toBeTruthy();
  });
});
