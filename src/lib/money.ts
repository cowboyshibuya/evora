import { t } from "./i18n";
/** Exact decimal parsing. Amounts never pass through floating point. */

export function minorDigits(currency: string) {
  try {
    return (
      new Intl.NumberFormat("en", {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

export type DecimalSeparator = "." | ",";

const SYMBOLS: Record<string, string[]> = {
  "€": ["EUR"],
  "£": ["GBP"],
  $: ["USD", "CAD", "AUD"],
};

/** Removes signs and symbols, leaving digits and separators. */
function split(text: string) {
  const compact = text.trim().replace(/[\s\u00a0\u202f'’]/g, "");
  const negative = /^\(.*\)$/.test(compact) || /[-−]/.test(compact);
  const symbol = compact.match(/[€£$]/)?.[0];
  const code = compact.match(/[A-Za-z]{3}/)?.[0]?.toUpperCase();
  return {
    negative,
    symbol,
    code,
    digits: compact
      .replace(/^[(]|[)]$/g, "")
      .replace(/[-−+€£$]|[A-Za-z]{3}/g, ""),
  };
}

/**
 * Finds the decimal separator used by a whole column. "1,234" on its own could
 * be 1.234 or 1234, so an ambiguous column returns null and the person chooses.
 */
export function detectDecimal(values: string[]): DecimalSeparator | null {
  let ambiguous = false;
  for (const value of values) {
    const { digits } = split(value);
    const dot = digits.lastIndexOf("."),
      comma = digits.lastIndexOf(",");
    if (dot < 0 && comma < 0) continue;
    if (dot >= 0 && comma >= 0) return dot > comma ? "." : ",";
    const mark = dot >= 0 ? "." : ",";
    const parts = digits.split(mark);
    if (parts.length > 2) return mark === "." ? "," : ".";
    if (parts[1].length !== 3 || parts[0].length > 3 || /^0?$/.test(parts[0]))
      return mark;
    ambiguous = true;
  }
  return ambiguous ? null : ".";
}

/** Returns signed integer minor units, or throws a message a person can act on. */
export function parseMinor(
  text: string,
  currency: string,
  decimal: DecimalSeparator = ".",
): number {
  const { negative, symbol, code, digits } = split(text);
  if (
    (symbol && !SYMBOLS[symbol].includes(currency)) ||
    (code && code !== currency)
  )
    throw new Error(
      t("“{value}” is not in {currency}.", { value: text.trim(), currency }),
    );
  const grouping = decimal === "." ? "," : ".";
  const parts = digits.split(decimal);
  const groups = parts[0].split(grouping);
  const places = minorDigits(currency);
  const fraction = (parts[1] || "").replace(/0+$/, "");
  if (
    !/\d/.test(digits) ||
    parts.length > 2 ||
    !/^\d*$/.test(parts[1] || "") ||
    groups.some((group) => !/^\d*$/.test(group)) ||
    (groups.length > 1 &&
      (!/^\d{1,3}$/.test(groups[0]) ||
        groups.slice(1).some((group) => group.length !== 3)))
  )
    throw new Error(
      t("“{value}” is not a valid amount.", { value: text.trim() }),
    );
  if (fraction.length > places)
    throw new Error(
      t("“{value}” has more decimals than {currency} uses.", {
        value: text.trim(),
        currency,
      }),
    );
  const minor = Number((groups.join("") || "0") + fraction.padEnd(places, "0"));
  if (!Number.isSafeInteger(minor))
    throw new Error(t("“{value}” is too large.", { value: text.trim() }));
  return negative && minor ? -minor : minor;
}

/** Reads an amount a person typed, accepting "12.50" and "12,50". */
export const parseTyped = (text: string, currency = "EUR") =>
  parseMinor(text, currency, detectDecimal([text]) ?? ".");

/** Minor units as a plain decimal for an input field, e.g. -5 → "-0.05". */
export function minorToInput(minor: number, currency = "EUR") {
  const places = minorDigits(currency);
  const digits = String(Math.abs(minor)).padStart(places + 1, "0");
  return `${minor < 0 ? "-" : ""}${digits.slice(0, digits.length - places)}${places ? `.${digits.slice(-places)}` : ""}`;
}
