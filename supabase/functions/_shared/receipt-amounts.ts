// Money amounts in OCR text of a bank receipt. Plain rules, no AI: strip what
// only looks like a number (phones, cards, dates, times, operation numbers),
// then rank amounts by the words around them.

const MAX_AMOUNT = 100_000;

/** Removed before looking for amounts. */
const NOT_MONEY: RegExp[] = [
  /\+?\d[\d  \-()]{8,}\d/g, // phone numbers (and other long spaced digit runs)
  /[*•xX·]{2,}\s*\d{2,4}/g, // masked card / account
  /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, // dates
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g, // times
  /№\s*\S+/g, // operation numbers
  /\d{7,}/g, // long ids
];

const AMOUNT = /(?<![\d.,])(\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?![\d.,:])/g;

const MAIN_WORDS = /(сумм|итог|к оплате|переведен|перевод|списан|оплачен|amount|total)/i;
const CURRENCY = /(сом|kgs|⃀|\d\s*с(?![а-яё]))/i;
const SIDE_WORDS = /(комисси|кэшб|кешб|бонус|баланс|остат|доступн)/i;

function amountsIn(line: string): number[] {
  let clean = line;
  for (const re of NOT_MONEY) clean = clean.replace(re, " ");
  const out: number[] = [];
  for (const m of clean.matchAll(AMOUNT)) {
    const whole = Number(m[1].replace(/[  ]/g, ""));
    const value = m[2] ? Number(`${whole}.${m[2]}`) : whole;
    if (value > 0 && value < MAX_AMOUNT) out.push(value);
  }
  return out;
}

/**
 * Amounts found in the receipt, most likely the transfer first: next to
 * «сумма / итого / переведено» or a currency, then other numbers, then
 * commission / cashback / balance lines. Unique, > 0, < 100 000.
 */
export function parseAmounts(text: string): number[] {
  const main: number[] = [];
  const other: number[] = [];
  const side: number[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const found = amountsIn(line);
    if (found.length === 0) return;
    const prev = lines[i - 1] ?? "";
    const labelAbove = MAIN_WORDS.test(prev) && amountsIn(prev).length === 0;
    if (SIDE_WORDS.test(line)) side.push(...found);
    else if (MAIN_WORDS.test(line) || CURRENCY.test(line) || labelAbove) main.push(...found);
    else other.push(...found);
  });
  return [...new Set([...main, ...other, ...side])];
}
