import { describe, expect, it } from "vitest";
import { parseAmounts } from "./receipt-amounts";

describe("parseAmounts", () => {
  it("reads an amount with a currency", () => {
    expect(parseAmounts("Сумма 480,00 KGS")).toEqual([480]);
  });

  it("reads thousands with a space and a decimal point", () => {
    expect(parseAmounts("Итого: 1 201.50 сом")).toEqual([1201.5]);
    expect(parseAmounts("Переведено 1 201 с")).toEqual([1201]);
  });

  it("does not take phone, card, date, time or operation numbers for amounts", () => {
    const text = [
      "Получатель +996 555 123 456",
      "Карта **** 1234",
      "Дата 12.12.2026",
      "Время 21:40",
      "№ 2026121100045",
      "Сумма 480 сом",
    ].join("\n");
    expect(parseAmounts(text)).toEqual([480]);
  });

  it("puts amounts next to «сумма» first and skips zero", () => {
    expect(parseAmounts("Комиссия 0 сом\nКэшбэк 5 сом\nСумма 960 сом")[0]).toBe(960);
    expect(parseAmounts("Комиссия 0 сом\nСумма 960 сом")).not.toContain(0);
  });

  it("reads a bare amount on its own line under a label", () => {
    expect(parseAmounts("Сумма перевода\n480")).toEqual([480]);
  });

  it("keeps an amount glued to its currency but drops letter+digit ids", () => {
    expect(parseAmounts("Итого 305,00с\nЧек 7ef6b929fa80891b0ae7\nOptima24")).toEqual([305]);
    expect(parseAmounts("Сумма 250KGS")).toEqual([250]);
  });

  it("returns nothing for empty text", () => {
    expect(parseAmounts("")).toEqual([]);
  });
});
