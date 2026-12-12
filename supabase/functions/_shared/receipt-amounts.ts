// Money amounts in OCR text of a bank receipt. Plain rules, no AI: strip what
// only looks like a number (phones, cards, dates, times, operation numbers),
// then rank amounts by the words around them.

const MAX_AMOUNT = 100_000;

/** Removed before looking for amounts. */
const NOT_MONEY: RegExp[] = [
  /\+?\d[\d  \-()]{8,}\d/g, // phone numbers (and other long spaced digit runs)
  /(?:[*•·]+|[xX]{2,})\s*\d{2,4}/g, // masked card / account: «**** 1234», «*2223»
  /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, // dates
  /\b\d{1,2}\s+(?:янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)[а-яё]*\.?,?\s+\d{4}/gi, // «03 окт. 2026»
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g, // times
  /№\s*\S+/g, // operation numbers
  /\d+(?:[.,]\d+)?\s*(?:%|[kKmMкКмМ][bBбБ]\/[sSсС])/g, // phone status bar: «67 %», «1 kB/s»
];

/** A number glued to its currency: «305,00с», «250KGS» — the only letter+digit word kept. */
const AMOUNT_WORD = /^[-+]?\d[\d.,]*(?:с|c|сом|kgs|⃀)$/i;
const LETTER = /[a-zа-яё]/i;

/**
 * Words that are ids, not money: a digit run of 7+ («561/996779050561/»), or
 * letters mixed with digits («d50d53b2-0f01-470c-8852-», «Optima24», «P1128…»).
 */
function isIdWord(word: string): boolean {
  if (/\d{7,}/.test(word)) return true;
  return /\d/.test(word) && LETTER.test(word) && !AMOUNT_WORD.test(word);
}

/** Lines that hold codes, account numbers, phones, licences or the phone status bar (LTE), never the paid amount. */
const ID_LINES = /(код|rrn|идентификатор|номер|сч[её]т|аккаунт|квитанц|телефон|поддержк|лицензи|\bid\b|\b(?:lte|[345]g)\b)/i;

/** A bank's address or legal details: the house number is not money, nor is the line it wraps onto. */
const ADDRESS = /(республика|бульвар|проспект|улиц|\bул\.|\bг\.\s|\bмкр|инн\b|окпо)/i;

const AMOUNT = /(?<![\d.,])(\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?![\d.,:])/g;

const MAIN_WORDS = /(сумм|итог|к оплате|переведен|перевод|списан|оплачен|amount|total)/i;
const CURRENCY = /(сом|kgs|⃀|\d\s*с(?![а-яё]))/i;
const SIDE_WORDS = /(комисси|кэшб|кешб|бонус|баланс|остат|доступн)/i;

function amountsIn(line: string): number[] {
  if (ID_LINES.test(line) || ADDRESS.test(line)) return [];
  // Whole id words go first: cutting a phone out of «561/996779050561/» would leave «561».
  let clean = line.split(/\s+/).filter((w) => !isIdWord(w)).join(" ");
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
    if (ADDRESS.test(prev) && /,\s*$/.test(prev)) return; // «бульвар Эркиндик,» / «21»
    const labelAbove = MAIN_WORDS.test(prev) && amountsIn(prev).length === 0;
    if (SIDE_WORDS.test(line)) side.push(...found);
    else if (MAIN_WORDS.test(line) || CURRENCY.test(line) || labelAbove) main.push(...found);
    else other.push(...found);
  });
  return [...new Set([...main, ...other, ...side])];
}
