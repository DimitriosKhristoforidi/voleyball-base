// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BoardLinkSheet } from "./BoardLinkSheet";

afterEach(cleanup);

describe("BoardLinkSheet", () => {
  it("offers to create a link when there is none", async () => {
    const onIssue = vi.fn(async () => "tok");
    render(<BoardLinkSheet isOpen token={null} onIssue={onIssue} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Создать ссылку" }));
    await waitFor(() => expect(onIssue).toHaveBeenCalledTimes(1));
  });

  it("shows the link; a new one is issued only after confirming", async () => {
    const onIssue = vi.fn(async () => "tok2");
    render(<BoardLinkSheet isOpen token="tok" onIssue={onIssue} onClose={vi.fn()} />);
    expect(screen.getByText(/\/board\/tok$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Новая ссылка" }));
    expect(onIssue).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Выпустить новую" }));
    await waitFor(() => expect(onIssue).toHaveBeenCalledTimes(1));
  });
});
