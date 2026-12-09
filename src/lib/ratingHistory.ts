/** Y range: whole numbers around the data, at least 2 points tall, inside 1..10. */
export function ratingDomain(values: number[]): [number, number] {
  let lo = Math.max(1, Math.floor(Math.min(...values)) - 1);
  let hi = Math.min(10, Math.ceil(Math.max(...values)) + 1);
  while (hi - lo < 2) {
    if (lo > 1) lo -= 1;
    else if (hi < 10) hi += 1;
    else break;
  }
  return [lo, hi];
}
