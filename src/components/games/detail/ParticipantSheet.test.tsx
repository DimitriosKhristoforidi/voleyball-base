// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ParticipantWithPlayer } from "@/types/domain";
import { ParticipantSheet } from "./ParticipantSheet";

vi.mock("@/services/receiptsService", () => ({
  receiptsService: { forParticipant: vi.fn().mockResolvedValue(null) },
}));

const participant = (over: Partial<ParticipantWithPlayer> = {}): ParticipantWithPlayer => ({
  id: "gp1",
  game_id: "g",
  player_id: "p1",
  status: "attended",
  has_paid: false,
  paid_amount: null,
  payment_method: null,
  is_billable: true,
  played_minutes: null,
  attendance_note: null,
  payment_note: null,
  waitlisted_at: null,
  created_at: "",
  updated_at: "",
  player: { id: "p1", full_name: "Ольга Петрова" } as ParticipantWithPlayer["player"],
  ...over,
});

function renderSheet(p: ParticipantWithPlayer, onPlayedPick = vi.fn()) {
  const noop = vi.fn();
  render(
    <MemoryRouter>
      <ParticipantSheet
        participant={p}
        payment={undefined}
        currency="KGS"
        gameDurationMinutes={180}
        pending={false}
        onOpenChange={noop}
        onStatus={noop}
        onBillable={noop}
        onHoursBlur={noop}
        onPlayedPick={onPlayedPick}
        onAmountBlur={noop}
        onMethod={noop}
        onRemove={noop}
      />
    </MemoryRouter>,
  );
  return onPlayedPick;
}

afterEach(cleanup);

describe("ParticipantSheet: сколько играл", () => {
  it("offers the whole game and half-hour steps, whole game selected by default", () => {
    renderSheet(participant());
    const full = screen.getByRole("radio", { name: "Вся игра · 3 ч" });
    expect(full.getAttribute("aria-checked")).toBe("true");
    for (const h of ["2,5 ч", "2 ч", "1,5 ч", "1 ч", "0,5 ч"]) {
      expect(screen.getByRole("radio", { name: h })).toBeTruthy();
    }
  });

  it("picks played minutes with one tap", () => {
    const onPick = renderSheet(participant());
    fireEvent.click(screen.getByRole("radio", { name: "2 ч" }));
    expect(onPick).toHaveBeenCalledWith(120);
  });

  it("goes back to the whole game as an empty value", () => {
    const onPick = renderSheet(participant({ played_minutes: 120 }));
    expect(screen.getByRole("radio", { name: "2 ч" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Вся игра · 3 ч" }));
    expect(onPick).toHaveBeenCalledWith(null);
  });
});
