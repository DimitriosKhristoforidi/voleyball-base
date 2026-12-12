// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RoundScoreSheet } from "./RoundScoreSheet";
import type { GameTeam } from "@/types/domain";

const blue = { id: "t1", name: "Синие", color: "blue" } as GameTeam;
const red = { id: "t2", name: "Красные", color: "red" } as GameTeam;

function setup(initial?: [number, number]) {
  const onSave = vi.fn(async () => {});
  render(<RoundScoreSheet isOpen teamA={blue} teamB={red} initial={initial} onSave={onSave} onClose={() => {}} />);
  return onSave;
}
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

afterEach(cleanup);

describe("RoundScoreSheet", () => {
  it("saves two numbers from numeric fields named after the teams", async () => {
    const onSave = setup();
    expect(field("Синие").inputMode).toBe("numeric");
    fireEvent.change(field("Синие"), { target: { value: "25" } });
    fireEvent.change(field("Красные"), { target: { value: "21" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(25, 21));
  });

  it.each([
    ["25", "25"],
    ["100", "3"],
    ["", "3"],
  ])("rejects %s : %s", (a, b) => {
    const onSave = setup();
    fireEvent.change(field("Синие"), { target: { value: a } });
    fireEvent.change(field("Красные"), { target: { value: b } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(screen.getByText("Счёт 0–99, ничьих не бывает")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("starts from the current score when fixing it", () => {
    setup([18, 25]);
    expect(field("Синие").value).toBe("18");
    expect(field("Красные").value).toBe("25");
  });
});
