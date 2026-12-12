// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PlayerRoundsCard } from "./PlayerRoundsCard";

afterEach(cleanup);

describe("PlayerRoundsCard", () => {
  it("shows rounds played, won, win rate and partners", () => {
    render(
      <PlayerRoundsCard
        rounds={{ played: 6, won: 4, partners: [{ player_id: "p2", full_name: "Аня", played: 6, won: 4 }] }}
      />,
    );
    expect(screen.getByText("Партии")).toBeTruthy();
    expect(screen.getByText("4 из 6")).toBeTruthy();
    expect(screen.getByText("67% побед")).toBeTruthy();
    expect(screen.getByText("Чаще выигрывает с")).toBeTruthy();
    expect(screen.getByText("Аня · 4 из 6")).toBeTruthy();
  });

  it("hides partners when nobody has 5 rounds together", () => {
    render(<PlayerRoundsCard rounds={{ played: 3, won: 1, partners: [] }} />);
    expect(screen.getByText("33% побед")).toBeTruthy();
    expect(screen.queryByText("Чаще выигрывает с")).toBeNull();
  });

  it.each([undefined, { played: 0, won: 0, partners: [] }])("renders nothing without rounds (%o)", (rounds) => {
    const { container } = render(<PlayerRoundsCard rounds={rounds} />);
    expect(container.textContent).toBe("");
  });
});
