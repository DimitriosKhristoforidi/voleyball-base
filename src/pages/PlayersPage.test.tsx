// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PlayersPage from "./PlayersPage";

vi.mock("@/services/playersService", () => ({
  playersService: {
    list: () => Promise.resolve([]),
    listEffectiveSkills: () => Promise.resolve([]),
  },
}));

afterEach(cleanup);

describe("PlayersPage", () => {
  it("links to the public player stats", async () => {
    render(
      <MemoryRouter>
        <PlayersPage />
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: "Статистика игроков" });
    expect(link.getAttribute("href")).toBe("/stats");
  });
});
