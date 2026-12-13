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

  it("while loading shows the real title and buttons, a skeleton only for the list", async () => {
    let resolve!: (rows: unknown[]) => void;
    list.mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    const { container } = renderWithQuery(
      <MemoryRouter>
        <PlayersPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Игроки" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Добавить игрока" })).toBeTruthy();
    expect(screen.getByRole("status", { name: "Загрузка" })).toBeTruthy();
    resolve([{ id: "p1", full_name: "Аня", is_active: true, pending_review: false }]);
    await screen.findByText("Аня");
    expect(screen.queryByRole("status", { name: "Загрузка" })).toBeNull();
    // Rows that replaced the skeleton come in with the ladder animation.
    expect(container.querySelector(".anim-stagger")).toBeTruthy();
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
    // Shown at once, before any new answer could arrive, and without animation.
    expect(screen.getByText("Аня")).toBeTruthy();
    expect(document.querySelector(".anim-stagger")).toBeNull();
  });
});
