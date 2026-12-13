/**
 * Russian decimal comma for numbers shown to people: 7.5 → «7,5».
 * Inputs and anything sent to the database keep the dot.
 */
export function formatDecimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}
