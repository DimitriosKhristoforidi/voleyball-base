// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SkeletonGroup, SkeletonList, SkeletonScreenHeader } from "./Skeleton";

afterEach(cleanup);

describe("Skeleton", () => {
  it("a group is one «Загрузка» status; blocks are hidden from screen readers", () => {
    const { container } = render(
      <SkeletonGroup>
        <SkeletonScreenHeader subtitle actions={1} />
        <SkeletonList rows={3} leading="avatar" trailing="text" />
      </SkeletonGroup>,
    );
    expect(screen.getByRole("status", { name: "Загрузка" })).toBeTruthy();
    const blocks = container.querySelectorAll(".skeleton");
    expect(blocks.length).toBeGreaterThan(10);
    for (const b of blocks) expect(b.closest("[aria-hidden]")).toBeTruthy();
  });

  it("list rows vary their title width", () => {
    const { container } = render(<SkeletonList rows={3} />);
    const titles = [...container.querySelectorAll(".skeleton.h-4")].map((e) => e.className);
    expect(new Set(titles).size).toBe(3);
  });
});
