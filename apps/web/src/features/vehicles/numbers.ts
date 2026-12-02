/**
 * A whole number with thousands separators: a first group of one to three digits (not starting with 0)
 * followed by groups of exactly three, all split by the same separator ("132.480", "1'234'567").
 */
const GROUPED_INTEGER = /^[1-9]\d{0,2}([.,'’]|\s)\d{3}(?:\1\d{3})*$/;

/**
 * Parses a whole number, plain ("132480") or typed with any thousands separator ("132.480", "132,480",
 * "132 480"). Anything else is NaN, decimals included: "1.5", "1,5" or "12.34" are not read as 15 or 1234.
 */
export function parseInteger(text: string): number | null {
  const compact = text.trim();
  if (compact === '') return null;
  if (/^\d+$/.test(compact)) return Number(compact);
  return GROUPED_INTEGER.test(compact) ? Number(compact.replace(/\D/g, '')) : Number.NaN;
}

/**
 * Parses an amount typed in either Spanish ("1.234,56") or English ("1,234.56") notation.
 * The last separator followed by one or two digits is taken as the decimal one.
 */
export function parseDecimal(text: string): number | null {
  const compact = text.replace(/[\s'’]/g, '');
  if (compact === '') return null;
  const match = /^(.*?)[.,](\d{1,2})$/.exec(compact);
  const [whole, fraction] = match ? [match[1] ?? '', match[2] ?? ''] : [compact, ''];
  const integer = whole.replace(/[.,]/g, '');
  if (!/^\d*$/.test(integer) || (integer === '' && fraction === '')) return Number.NaN;
  return Number(`${integer || '0'}.${fraction || '0'}`);
}
