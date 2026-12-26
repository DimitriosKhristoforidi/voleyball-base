// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Scoreboard } from "./Scoreboard";
import type { BoardApi } from "@/lib/scoreboard";

const blue = { id: "t1", name: "Синие", color: "blue" };
const white = { id: "t2", name: "Белые", color: "amber" };
const round = {
  id: "r1", game_id: "g1", team_a_id: "t1", team_b_id: "t2", score_a: 3, score_b: 2,
  status: "playing" as const, started_at: "2026-12-12T15:00:00Z", finished_at: null, updated_at: "2026-12-12T15:00:00Z",
};

let api: { [K in keyof BoardApi]: ReturnType<typeof vi.fn> };
beforeEach(() => {
  localStorage.clear();
  api = { setScore: vi.fn(async () => {}), finish: vi.fn(async () => {}), cancel: vi.fn(async () => {}) };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const tap = (name: RegExp) => {
  const el = screen.getByRole("button", { name });
  fireEvent.pointerDown(el, { clientX: 0, clientY: 0, pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: 0, clientY: 0, pointerId: 1 });
};

function renderRound(r = round) {
  const onFinished = vi.fn();
  render(<Scoreboard round={r} teamA={blue} teamB={white} api={api as unknown as BoardApi} onClose={vi.fn()} onFinished={onFinished} />);
  return { onFinished };
}

describe("Scoreboard", () => {
  it("opens both lineups from «Составы»", async () => {
    render(
      <Scoreboard
        teamA={{ ...blue, lineup: ["Азамат", "Бекжан"] }}
        teamB={{ ...white, lineup: ["Нурлан"] }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText("Азамат")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Составы" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Азамат")).toBeTruthy();
    expect(within(dialog).getByText("Бекжан")).toBeTruthy();
    expect(within(dialog).getByText("Нурлан")).toBeTruthy();
  });

  it("has no «Составы» without lineups", () => {
    render(<Scoreboard teamA={blue} teamB={white} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Составы" })).toBeNull();
  });

  it("hands the score back on close, so the game screen shows it at once", async () => {
    const onClose = vi.fn();
    render(<Scoreboard round={{ ...round, score_a: 0, score_b: 0 }} teamA={blue} teamB={white} api={api as unknown as BoardApi} onClose={onClose} />);
    tap(/^Синие: 0/);
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledWith({ a: 1, b: 0 }));
  });

  it("counts taps and saves only the latest score", async () => {
    renderRound({ ...round, score_a: 0, score_b: 0 });
    tap(/^Синие: 0/);
    tap(/^Синие: 1/);
    expect(screen.getByRole("button", { name: /^Синие: 2/ })).toBeTruthy();
    await waitFor(() => expect(api.setScore).toHaveBeenCalledWith("r1", 2, 0));
    expect(api.setScore).toHaveBeenCalledTimes(1);
  });

  it("swaps the halves; points still go to the right team", async () => {
    renderRound({ ...round, score_a: 0, score_b: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Стороны" }));
    const pads = screen.getAllByRole("button", { name: /плюс очко/ });
    expect(pads[0].getAttribute("aria-label")).toMatch(/^Белые/);
    tap(/^Белые: 0/);
    await waitFor(() => expect(api.setScore).toHaveBeenCalledWith("r1", 0, 1));
  });

  it("shows when the network is down and retries", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.setScore.mockRejectedValueOnce(new Error("net"));
    renderRound();
    tap(/^Синие: 3/);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByText("Нет сети, повторим")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(screen.getByText("Сохранено")).toBeTruthy();
    expect(api.setScore).toHaveBeenLastCalledWith("r1", 4, 2);
  });

  it("starts from a fresher score kept on the device and sends it", async () => {
    localStorage.setItem("vb-board-score:r1", JSON.stringify({ a: 7, b: 5, at: "2026-12-12T15:05:00Z" }));
    renderRound();
    expect(screen.getByRole("button", { name: /^Синие: 7/ })).toBeTruthy();
    await waitFor(() => expect(api.setScore).toHaveBeenCalledWith("r1", 7, 5));
  });

  it("finishes with the final score; a draw is refused", async () => {
    const { onFinished } = renderRound({ ...round, score_a: 10, score_b: 10 });
    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Сохранить" }));
    expect(await within(sheet).findByText(/ничьих не бывает/)).toBeTruthy();
    expect(api.finish).not.toHaveBeenCalled();
    fireEvent.change(within(sheet).getByLabelText("Синие"), { target: { value: "25" } });
    fireEvent.change(within(sheet).getByLabelText("Белые"), { target: { value: "20" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(api.finish).toHaveBeenCalledWith("r1", 25, 20));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(localStorage.getItem("vb-board-score:r1")).toBeNull();
  });

  it("keeps the sheet open with the error when finishing fails", async () => {
    api.finish.mockRejectedValueOnce(new Error("Нет сети"));
    const { onFinished } = renderRound({ ...round, score_a: 25, score_b: 20 });
    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Сохранить" }));
    expect(await within(sheet).findByText("Нет сети")).toBeTruthy();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("free mode: counts on the device only, survives a reload, resets", async () => {
    const { unmount } = render(<Scoreboard teamA={blue} teamB={white} onClose={vi.fn()} />);
    tap(/^Синие: 0/);
    expect(screen.queryByRole("button", { name: "Завершить" })).toBeNull();
    unmount();
    render(<Scoreboard teamA={blue} teamB={white} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: /^Синие: 1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    fireEvent.click(await screen.findByRole("button", { name: "Сбросить счёт" }));
    expect(await screen.findByRole("button", { name: /^Синие: 0/ })).toBeTruthy();
  });

  it("stops saving and says so when the round was closed elsewhere", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.setScore.mockRejectedValue({ message: "round not playing" });
    renderRound();
    tap(/^Синие: 3/);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByText("Партию уже завершили или отменили — счёт не сохраняется")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(api.setScore).toHaveBeenCalledTimes(1);
  });

  it("finishing a round closed elsewhere shows a Russian message", async () => {
    api.finish.mockRejectedValue({ message: "round not playing" });
    renderRound();
    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Сохранить" }));
    expect(await within(sheet).findByText("Партию уже завершили или отменили")).toBeTruthy();
  });
});
