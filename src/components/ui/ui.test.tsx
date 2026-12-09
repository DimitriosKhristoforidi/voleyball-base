import { Check } from "lucide-react";
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  Avatar,
  Banner,
  Pill,
  PillGroup,
  ProgressBar,
  Rating,
  Segmented,
  TapToggle,
  TimeField,
  DateField,
} from "./index";

afterEach(cleanup);

describe("TapToggle", () => {
  it("reflects pressed state and calls onToggle once per click", () => {
    const onToggle = vi.fn();
    render(
      <TapToggle label="Пришёл" pressed={false} tone="accent" onToggle={onToggle}>
        <Check />
      </TapToggle>,
    );
    const btn = screen.getByRole("button", { name: "Пришёл" });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("does not fire when disabled", () => {
    const onToggle = vi.fn();
    render(
      <TapToggle label="Оплатил" pressed tone="money" onToggle={onToggle} disabled>
        ₸
      </TapToggle>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Оплатил" }));
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe("Pill", () => {
  it("filter pill exposes aria-pressed", () => {
    render(
      <Pill variant="filter" active>
        Все
      </Pill>,
    );
    expect(screen.getByRole("button", { name: "Все" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("PillGroup", () => {
  const options = [
    { value: "cash", label: "Наличные" },
    { value: "bank_transfer", label: "Перевод" },
  ] as const;

  it("selects an option", () => {
    const onChange = vi.fn();
    render(<PillGroup label="Способ" value="cash" options={[...options]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Перевод" }));
    expect(onChange).toHaveBeenCalledWith("bank_transfer");
  });

  it("clears the selection only when allowEmpty", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PillGroup label="Способ" value="cash" options={[...options]} onChange={onChange} allowEmpty />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Наличные" }));
    expect(onChange).toHaveBeenCalledWith(null);
    onChange.mockClear();
    rerender(<PillGroup label="Способ" value="cash" options={[...options]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Наличные" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Segmented", () => {
  it("marks the active tab and switches", () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="Раздел"
        value="players"
        options={[
          { value: "players", label: "Игроки" },
          { value: "teams", label: "Команды" },
        ]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("tab", { name: "Игроки" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Команды" }));
    expect(onChange).toHaveBeenCalledWith("teams");
  });
});

describe("Avatar", () => {
  it("shows initials", () => {
    render(<Avatar name="Алексей Ким" />);
    expect(screen.getByText("АК")).toBeTruthy();
  });
});

describe("Banner", () => {
  it("uses role=alert for danger", () => {
    render(<Banner tone="danger">Ошибка</Banner>);
    expect(screen.getByRole("alert").textContent).toBe("Ошибка");
  });
});

describe("ProgressBar", () => {
  it("reports percentage", () => {
    render(<ProgressBar value={30} max={120} label="Собрано" />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
  });
});

describe("Rating", () => {
  it("renders 1..10 and reports the clicked value", () => {
    const onChange = vi.fn();
    render(<Rating label="Алексей: Сила" caption="Сила" value={5} onChange={onChange} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(10);
    expect(screen.getByText("Сила")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Алексей: Сила: 7" }));
    expect(onChange).toHaveBeenCalledWith(7);
  });

  it("marks only the current value as pressed and keeps it on a repeat tap", () => {
    const onChange = vi.fn();
    render(<Rating label="Сила" value={7} onChange={onChange} />);
    const pressed = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual(["7"]);
    fireEvent.click(screen.getByRole("button", { name: "Сила: 7" }));
    expect(onChange).toHaveBeenCalledWith(7);
  });

  it("read-only shows the value with one decimal", () => {
    render(<Rating label="Рейтинг" value={7.4} />);
    expect(screen.getByLabelText("Рейтинг: 7.4").textContent).toContain("7.4");
  });
});

describe("TimeField", () => {
  it("shows an off-grid value and keeps it on Done", async () => {
    const onChange = vi.fn();
    render(<TimeField label="Начало" value="20:10" onChange={onChange} required />);
    const field = screen.getByRole("button", { name: /Начало/ });
    expect(field.textContent).toContain("20:10");
    fireEvent.click(field);
    fireEvent.click(await screen.findByRole("button", { name: "Готово" }));
    expect(onChange).toHaveBeenCalledWith("20:10");
  });

  it("quick time picks and closes", async () => {
    const onChange = vi.fn();
    render(<TimeField label="Начало" value="20:00" onChange={onChange} required />);
    fireEvent.click(screen.getByRole("button", { name: /Начало/ }));
    fireEvent.click(await screen.findByRole("button", { name: "19:30" }));
    expect(onChange).toHaveBeenCalledWith("19:30");
  });

  it("optional field can be cleared", async () => {
    const onChange = vi.fn();
    render(<TimeField label="Окончание" value="22:00" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Окончание/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Очистить" }));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("required field has no clear button", async () => {
    render(<TimeField label="Начало" value="20:00" onChange={() => {}} required />);
    fireEvent.click(screen.getByRole("button", { name: /Начало/ }));
    await screen.findByRole("button", { name: "Готово" });
    expect(screen.queryByRole("button", { name: "Очистить" })).toBeNull();
  });

  it("wheel tap changes hour, Done reports it", async () => {
    const onChange = vi.fn();
    render(<TimeField label="Начало" value="20:00" onChange={onChange} required />);
    fireEvent.click(screen.getByRole("button", { name: /Начало/ }));
    fireEvent.click(await screen.findByRole("option", { name: "18 ч" }));
    fireEvent.click(screen.getByRole("option", { name: "45 мин" }));
    fireEvent.click(screen.getByRole("button", { name: "Готово" }));
    expect(onChange).toHaveBeenCalledWith("18:45");
  });
});

describe("DateField", () => {
  it("shows the date, navigates months and picks a day", async () => {
    const onChange = vi.fn();
    render(<DateField label="Дата" value="2026-12-04" onChange={onChange} required />);
    const field = screen.getByRole("button", { name: /Дата/ });
    expect(field.textContent).toContain("Пт, 4 декабря");
    fireEvent.click(field);
    expect(await screen.findByText("Декабрь 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Предыдущий месяц" }));
    expect(screen.getByText("Ноябрь 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "15 ноября 2026" }));
    expect(onChange).toHaveBeenCalledWith("2026-11-15");
  });
});

describe("picker sheets — review fixes", () => {
  it("TimeField returns focus to the field after closing", async () => {
    render(<TimeField label="Окончание" value="22:00" onChange={() => {}} />);
    const field = screen.getByRole("button", { name: /Окончание/ });
    field.focus();
    fireEvent.click(field);
    fireEvent.click(await screen.findByRole("button", { name: "Готово" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(field);
  });

  it("DateField returns focus to the field after picking", async () => {
    render(<DateField label="Дата" value="2026-12-04" onChange={() => {}} required />);
    const field = screen.getByRole("button", { name: /Дата/ });
    field.focus();
    fireEvent.click(field);
    fireEvent.click(await screen.findByRole("button", { name: "15 декабря 2026" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(field);
  });

  it("Done right after scrolling the wheel saves the centred row", async () => {
    const onChange = vi.fn();
    render(<TimeField label="Начало" value="20:00" onChange={onChange} required />);
    fireEvent.click(screen.getByRole("button", { name: /Начало/ }));
    const hours = await screen.findByRole("listbox", { name: "Часы" });
    hours.scrollTop = 44 * 21;
    fireEvent.scroll(hours);
    fireEvent.click(screen.getByRole("button", { name: "Готово" }));
    expect(onChange).toHaveBeenCalledWith("21:00");
  });
});
