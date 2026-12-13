// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithQuery } from "@/test/queryWrapper";
import { MemoryRouter } from "react-router-dom";
import type { PaymentReceipt } from "@/types/domain";

const receipts: PaymentReceipt[] = [
  {
    id: "r1",
    created_at: "2026-12-10T10:00:00Z",
    status: "needs_review",
    reason: "Сумма в чеке не подходит к долгам",
    player: { id: "p1", full_name: "Алексей Ким" },
    telegram_user_id: 1,
    amounts_found: [450],
    amount_paid: null,
    participant_ids: [],
  },
  {
    id: "r2",
    created_at: "2026-12-10T09:00:00Z",
    status: "needs_review",
    reason: "Незнакомый отправитель в Telegram",
    player: null,
    telegram_user_id: 2,
    amounts_found: [500],
    amount_paid: null,
    participant_ids: [],
  },
];

const resolve = vi.fn((..._args: unknown[]) => Promise.resolve());

vi.mock("@/services/receiptsService", () => ({
  RECEIPT_GONE: "Чек больше недоступен в Telegram",
  receiptsService: {
    listForReview: () => Promise.resolve(receipts),
    unpaidGameIds: () => Promise.resolve([]),
    image: () => new Promise(() => undefined),
    resolve: (...args: unknown[]) => resolve(...args),
  },
}));
vi.mock("@/services/gamesService", () => ({
  gamesService: { getDetail: () => Promise.resolve(null) },
  gameParticipantsService: { update: () => Promise.resolve() },
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/playersService", () => ({
  playersService: { list: () => Promise.resolve([]) },
}));

const renderPage = async () => {
  const { default: ReceiptsPage } = await import("./ReceiptsPage");
  renderWithQuery(
    <MemoryRouter>
      <ReceiptsPage />
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  resolve.mockClear();
});

describe("ReceiptsPage", () => {
  it("shows the reason and the amounts found in the receipt", async () => {
    await renderPage();
    expect(await screen.findByText("Сумма в чеке не подходит к долгам")).toBeTruthy();
    expect(screen.getByText(/450/)).toBeTruthy();
    expect(screen.getByText("Незнакомый в Telegram")).toBeTruthy();
  });

  it("«Отклонить» after confirmation dismisses the receipt", async () => {
    await renderPage();
    const card = (await screen.findByText("Алексей Ким")).closest("article")!;
    fireEvent.click(within(card as HTMLElement).getByRole("button", { name: "Отклонить" }));
    fireEvent.click(await screen.findByRole("button", { name: "Отклонить чек" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith("r1", "dismissed"));
  });

  it("a receipt the bot never read says so instead of «not found»", async () => {
    receipts.push({ ...receipts[0], id: "r3", reason: "Этот чек уже присылали", amounts_found: null });
    try {
      await renderPage();
      expect(await screen.findByText("Бот не читал сумму: чек на проверке без разбора")).toBeTruthy();
    } finally {
      receipts.pop();
    }
  });

  it("an unknown sender has no payment buttons until a player is chosen", async () => {
    await renderPage();
    const card = (await screen.findByText("Незнакомый в Telegram")).closest("article")!;
    expect(within(card as HTMLElement).queryByRole("button", { name: /Отметить оплату/ })).toBeNull();
    expect(within(card as HTMLElement).getByText("Выберите игрока, чтобы увидеть его долги")).toBeTruthy();
  });
});
