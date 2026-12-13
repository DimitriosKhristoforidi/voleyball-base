// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ScorePad } from "./ScorePad";

afterEach(cleanup);

function pad() {
  const onPoint = vi.fn();
  render(<ScorePad label="Синие" value={4} colorClass="bg-blue-500" onPoint={onPoint} />);
  return { onPoint, el: screen.getByRole("button", { name: "Синие: 4, плюс очко" }) };
}

function swipe(el: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.click(el);
}

describe("ScorePad", () => {
  it("a tap adds one point, once", () => {
    const { onPoint, el } = pad();
    swipe(el, [0, 100], [2, 103]);
    expect(onPoint).toHaveBeenCalledTimes(1);
    expect(onPoint).toHaveBeenCalledWith(1);
  });

  it("a swipe down takes a point off; a sideways swipe does nothing", () => {
    const { onPoint, el } = pad();
    swipe(el, [0, 100], [0, 150]);
    expect(onPoint).toHaveBeenLastCalledWith(-1);
    swipe(el, [0, 100], [80, 110]);
    expect(onPoint).toHaveBeenCalledTimes(1);
  });

  it("tells a screen reader how to take a point off", () => {
    const { el } = pad();
    expect(el.getAttribute("aria-keyshortcuts")).toBe("ArrowUp ArrowDown");
    const hint = document.getElementById(el.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Стрелка вниз или свайп вниз — минус очко");
  });

  it("announces the new score, a point off too", () => {
    const { rerender } = render(<ScorePad label="Белые" value={4} colorClass="bg-blue-500" onPoint={vi.fn()} />);
    const live = screen.getByRole("status");
    expect(live.getAttribute("aria-live")).toBe("polite");
    rerender(<ScorePad label="Белые" value={3} colorClass="bg-blue-500" onPoint={vi.fn()} />);
    expect(live.textContent).toBe("Белые: 3");
  });

  it("works from the keyboard", () => {
    const { onPoint, el } = pad();
    fireEvent.keyDown(el, { key: "ArrowDown" });
    fireEvent.keyDown(el, { key: "Enter" });
    expect(onPoint.mock.calls).toEqual([[-1], [1]]);
  });
});
