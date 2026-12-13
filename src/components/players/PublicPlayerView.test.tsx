// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PublicPlayerView } from "./PublicPlayerView";
import { PLAYER_ALL_SKILL_FIELDS, type PublicPlayer, type SkillValues } from "@/types/domain";

const empty = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, null])) as SkillValues;
const rated = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 7])) as SkillValues;
const player: PublicPlayer = {
  id: "p1", full_name: "Азим", positions: ["setter"], skills: rated, rating: 9.4, peer_count: 9, source: "peers",
  attended_90: 4, games_90: 5, games_total: 12,
  recent: [{ game_date: "2026-12-12", attended: true }],
  group_avg: rated,
  rounds: { played: 5, won: 3, partners: [{ player_id: "p2", full_name: "Марина", played: 5, won: 3 }, { player_id: "p3", full_name: "Тимур", played: 5, won: 3 }] },
};

function show(p: PublicPlayer = player, extra?: { back?: boolean; actions?: React.ReactNode }) {
  render(
    <MemoryRouter>
      <PublicPlayerView player={p} {...extra} />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("PublicPlayerView", () => {
  it("rating line: star, value and «9 оценок»", () => {
    show();
    expect(screen.getByLabelText("Рейтинг: 9,4")).toBeTruthy();
    expect(screen.getByText("9 оценок")).toBeTruthy();
    expect(screen.queryByText(/оценок от ребят/)).toBeNull();
  });

  it("few ratings say so", () => {
    show({ ...player, rating: null, source: "none", peer_count: 1 });
    expect(screen.getByText("мало оценок")).toBeTruthy();
  });

  it("«Назад» and «Сравнить» share the row with the name", () => {
    show();
    const row = screen.getByRole("heading", { name: "Азим" }).closest("[data-row='head']")!;
    expect(row.contains(screen.getByRole("link", { name: "Ко всем игрокам" }))).toBe(true);
    expect(row.contains(screen.getByRole("link", { name: "Сравнить" }))).toBe(true);
  });

  it("extra actions go into the same row", () => {
    show(player, { back: false, actions: <button type="button">Это не я</button> });
    const row = screen.getByRole("heading", { name: "Азим" }).closest("[data-row='head']")!;
    expect(row.contains(screen.getByRole("button", { name: "Это не я" }))).toBe(true);
    expect(screen.queryByRole("link", { name: "Ко всем игрокам" })).toBeNull();
  });

  it("attendance and rounds are two tiles, without the row of dots", () => {
    show();
    expect(screen.getByText("4 из 5")).toBeTruthy();
    expect(screen.getByText("игр за 3 месяца")).toBeTruthy();
    expect(screen.getByText("60%")).toBeTruthy();
    expect(screen.getByText("побед в партиях, 3 из 5")).toBeTruthy();
    expect(screen.getByText("Чаще выигрывает с: Марина, Тимур")).toBeTruthy();
    expect(screen.queryByText(/Последние игры/)).toBeNull();
    expect(screen.queryByLabelText("Последние игры")).toBeNull();
  });

  it("no rounds: only the attendance tile", () => {
    show({ ...player, rounds: { played: 0, won: 0, partners: [] } });
    expect(screen.getByText("4 из 5")).toBeTruthy();
    expect(screen.queryByText(/побед в партиях/)).toBeNull();
  });

  it("two columns on a computer: skills on the right", () => {
    show();
    const grid = screen.getByRole("heading", { name: "Азим" }).closest("[data-layout='columns']")!;
    expect(grid.className).toContain("md:grid-cols-2");
    const [left, right] = Array.from(grid.children);
    expect(left.contains(screen.getByText("4 из 5"))).toBe(true);
    expect(right.textContent).toContain("Навыки");
  });

  it("skills with too few ratings still say so", () => {
    show({ ...player, rating: null, source: "none", skills: empty });
    expect(screen.getByText("Пока мало оценок — нужно 3 оценки за 90 дней")).toBeTruthy();
  });
});
