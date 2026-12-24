// Digits with at most one separator; a comma counts as the decimal point, as German keyboards type it.
const DECIMAL = /^\d+(?:[.,]\d+)?$/;
// Thousands as a number format writes them; "0.500" is no such number.
const GROUPED = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/;

/** A non-negative number as typed, "1,5" and "1.5" alike; NaN for anything else, empty included. */
export function parseDecimal(text: string): number {
  const trimmed = text.trim();
  return DECIMAL.test(trimmed) ? Number(trimmed.replace(',', '.')) : NaN;
}

/** As parseDecimal, for a whole-number field: there "10.000" and "10,000" are ten thousand. */
export function parseWhole(text: string): number {
  const trimmed = text.trim();
  return GROUPED.test(trimmed)
    ? Number(trimmed.replaceAll(/[.,]/g, ''))
    : parseDecimal(trimmed);
}
