// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import DashboardPage from "./DashboardPage";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: "light", toggleTheme: vi.fn() }) }));
vi.mock("@/services/gamesService", () => ({
  gamesService: {
    listUpcoming: () => Promise.resolve([]),
    getDetail: () => Promise.resolve(null),
  },
  gameParticipantsService: {
    listUnpaid: () =>
      Promise.resolve([
        {
          id: "gp1",
          game_id: "g1",
          has_paid: false,
          status: "attended",
          player: { id: "p1", full_name: "Аня" },
          game: { id: "g1", game_date: "2026-12-12", status: "planned", venue: { name: "Кийизбаева" } },
        },
      ]),
  },
}));
vi.mock("@/services/playersService", () => ({ playersService: { list: () => Promise.resolve([]) } }));
vi.mock("@/services/receiptsService", () => ({ receiptsService: { countForReview: () => Promise.resolve(0) } }));
vi.mock("@/services/telegramService", () => ({ telegramService: {} }));

afterEach(cleanup);

describe("DashboardPage", () => {
  it("keeps debtors of a past game when no game is ahead", async () => {
    renderWithQuery(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Аня")).toBeTruthy();
    expect(screen.getByText("Кто должен · 1")).toBeTruthy();
    expect(screen.getByText(/12 декабря.*Кийизбаева/)).toBeTruthy();
  });
});
