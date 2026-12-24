import { t } from "./i18n";
import type { Entry, OriginalPayment, TransactionRule } from "./types";
import { detectDecimal, parseMinor, type DecimalSeparator } from "./money";
import { findRule } from "./classification";
import { TRANSACTION_CATEGORIES } from "./transaction-options";

export const IMPORT_MAX_ROWS = 5000;

export const IMPORT_FIELDS = [
  { key: "title", label: "Description" },
  { key: "reference", label: "Reference" },
  { key: "date", label: "Date" },
  { key: "startDate", label: "Start date, while pending" },
  { key: "amount", label: "Amount (signed)" },
  { key: "moneyIn", label: "Money in" },
  { key: "moneyOut", label: "Money out" },
  { key: "bankId", label: "Bank transaction ID" },
  { key: "status", label: "Status" },
  { key: "currency", label: "Account currency" },
  { key: "originalAmount", label: "Original amount" },
  { key: "originalCurrency", label: "Original currency" },
  { key: "rate", label: "Exchange rate" },
  { key: "fee", label: "Bank fee" },
  { key: "category", label: "Category" },
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
export type ColumnMapping = Partial<Record<ImportField, string>>;

export const DATE_FORMATS = [
  { value: "ymd", label: "2026-12-31" },
  { value: "dmy", label: "31/12/2026" },
  { value: "mdy", label: "12/31/2026" },
  { value: "text", label: "31 Dec 2026" },
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number]["value"];

export interface ImportSettings {
  mapping: ColumnMapping;
  /** Empty means detect from the file; ambiguous files ask. */
  dateFormat: DateFormat | "";
  decimal: DecimalSeparator | "";
  /** Whether the bank's amount already includes its fee. */
  feeMode: "included" | "separate" | "";
}
export interface ImportPreset {
  id: string;
  name: string;
  headers: string[];
  settings: ImportSettings;
}
export const EMPTY_SETTINGS: ImportSettings = {
  mapping: {},
  dateFormat: "",
  decimal: "",
  feeMode: "",
};

const NAMES: Record<ImportField, string[]> = {
  title: ["title", "description", "name", "titre", "libellé", "libelle"],
  reference: ["reference", "référence"],
  startDate: [],
  date: ["date", "transaction date", "date de transaction"],
  amount: ["amount", "montant"],
  moneyIn: ["money in", "credit", "crédit"],
  moneyOut: ["money out", "debit", "débit"],
  bankId: ["id", "transaction id"],
  status: ["status", "state"],
  currency: ["currency", "account currency"],
  originalAmount: ["original amount"],
  originalCurrency: ["original currency"],
  rate: ["exchange rate", "rate"],
  fee: ["fee"],
  category: ["category", "catégorie", "categorie"],
};
/** Suggests columns by exact name. The person checks them before importing. */
export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  for (const { key } of IMPORT_FIELDS) {
    const header = headers.find((h) =>
      NAMES[key].includes(h.trim().toLowerCase()),
    );
    if (header) mapping[key] = header;
  }
  return mapping;
}

/**
 * Revolut Business transaction statement, CSV. "Total amount" is what moves the
 * balance, with any fee inside. The completion date is empty while pending.
 */
export const REVOLUT_BUSINESS: ImportPreset = {
  id: "revolut-business",
  name: "Revolut Business",
  headers:
    "Date started (UTC),Date completed (UTC),ID,Type,State,Description,Reference,Payer,Card number,Card label,Card state,Orig currency,Orig amount,Payment currency,Amount,Total amount,Exchange rate,Fee,Fee currency,Balance,Account,International account number,Beneficiary account number,Beneficiary sort code or routing number,Beneficiary IBAN,Beneficiary BIC,Beneficiary name,MCC,Related transaction id,Spend program,Sender account,Sender name,Card references".split(
      ",",
    ),
  settings: {
    mapping: {
      title: "Description",
      reference: "Reference",
      date: "Date completed (UTC)",
      startDate: "Date started (UTC)",
      amount: "Total amount",
      bankId: "ID",
      status: "State",
      currency: "Payment currency",
      originalAmount: "Orig amount",
      originalCurrency: "Orig currency",
      rate: "Exchange rate",
      fee: "Fee",
    },
    dateFormat: "ymd",
    decimal: ".",
    feeMode: "included",
  },
};

/** A setup saved for exactly these columns, or a bank we know. */
export function presetFor(headers: string[], presets: ImportPreset[]) {
  return (
    presets.find(
      (p) =>
        p.headers.length === headers.length &&
        p.headers.every((h, i) => h === headers[i]),
    ) ||
    // The bank may add columns; the ones we read must all be there.
    [REVOLUT_BUSINESS].find((p) =>
      Object.values(p.settings.mapping).every((h) => headers.includes(h)),
    )
  );
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,].*)?$/;

function calendarDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return null;
  return date.toISOString().slice(0, 10);
}

/** Finds the date format of a column, or null when day and month are unclear. */
export function detectDateFormat(values: string[]): DateFormat | null {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (!filled.length) return null;
  if (filled.every((v) => /^\d{4}-\d{1,2}-\d{1,2}/.test(v))) return "ymd";
  if (filled.every((v) => /[a-z]{3}/i.test(v) && parseDate(v, "text")))
    return "text";
  const parts = filled.map((v) => v.match(NUMERIC_DATE));
  if (parts.some((p) => p && Number(p[1]) > 12)) return "dmy";
  if (parts.some((p) => p && Number(p[2]) > 12)) return "mdy";
  return null;
}

export function parseDate(text: string, format: DateFormat): string | null {
  const value = text.trim();
  if (format === "ymd") {
    const p = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
    return p && calendarDate(+p[1], +p[2], +p[3]);
  }
  if (format === "text") {
    const a = value.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*\.?,?[ -](\d{4})/i),
      b = value.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/i);
    const [day, month, year] = a
      ? [a[1], a[2], a[3]]
      : b
        ? [b[2], b[1], b[3]]
        : [];
    const index = MONTHS.indexOf(String(month).toLowerCase());
    return index < 0 ? null : calendarDate(+year!, index + 1, +day!);
  }
  const p = value.match(NUMERIC_DATE);
  return (
    p &&
    (format === "dmy"
      ? calendarDate(+p[3], +p[2], +p[1])
      : calendarDate(+p[3], +p[1], +p[2]))
  );
}

export interface ImportRow {
  /** Line in the file, counting the header as 1. */
  line: number;
  title: string;
  reference?: string;
  date: string;
  amount: number;
  category: string;
  bankId: string;
  original?: OriginalPayment;
  /** Why the row needs a decision even though it could be read. */
  concern?: string;
  wrongCurrency?: boolean;
}
export interface ReadResult {
  rows: ImportRow[];
  errors: { line: number; message: string }[];
  /** A choice needed for the whole file before any row can be read. */
  questions: ("columns" | "date" | "decimal" | "fee")[];
  dateFormat: DateFormat | null;
  decimal: DecimalSeparator | null;
}

const AMOUNTS = [
  "amount",
  "moneyIn",
  "moneyOut",
  "originalAmount",
  "fee",
] as const;

/** Turns file rows into transactions. Anything unclear is asked, not guessed. */
export function readRows(
  raw: Record<string, string>[],
  settings: ImportSettings,
  currency: string,
): ReadResult {
  const { mapping } = settings;
  const cell = (row: Record<string, string>, field: ImportField) =>
    (mapping[field] && row[mapping[field]!]?.trim()) || "";
  const column = (field: ImportField) =>
    raw.map((row) => cell(row, field)).filter(Boolean);
  const questions: ReadResult["questions"] = [];
  if (
    !mapping.title ||
    !mapping.date ||
    !(mapping.amount || (mapping.moneyIn && mapping.moneyOut))
  )
    questions.push("columns");
  const dateFormat = settings.dateFormat || detectDateFormat(column("date"));
  if (mapping.date && !dateFormat) questions.push("date");
  const decimal =
    settings.decimal || detectDecimal(AMOUNTS.flatMap((f) => column(f)));
  if (!decimal) questions.push("decimal");
  const hasFees = column("fee").some((v) => /[1-9]/.test(v));
  if (hasFees && !settings.feeMode) questions.push("fee");
  const result: ReadResult = {
    rows: [],
    errors: [],
    questions,
    dateFormat,
    decimal,
  };
  if (questions.length) return result;

  raw.forEach((row, i) => {
    const line = i + 2;
    try {
      const status = cell(row, "status"),
        settled =
          !status || /^(completed|settled|booked|posted)$/i.test(status);
      // Only an unsettled row may lack its date. It then goes to review.
      const dateText =
          cell(row, "date") || (settled ? "" : cell(row, "startDate")),
        date = parseDate(dateText, dateFormat!);
      if (!date)
        throw new Error(
          dateText
            ? t("“{dateText}” is not a date in this format.", { dateText })
            : t("The date is empty."),
        );
      const title = cell(row, "title").slice(0, 240);
      if (!title) throw new Error(t("The description is empty."));
      const read = (field: ImportField, code = currency) => {
        const text = cell(row, field);
        return text ? parseMinor(text, code, decimal!) : undefined;
      };
      let amount = read("amount");
      if (!mapping.amount) {
        const moneyIn = read("moneyIn"),
          moneyOut = read("moneyOut");
        if (moneyIn && moneyOut)
          throw new Error(t("This row has both money in and money out."));
        amount = moneyIn
          ? Math.abs(moneyIn)
          : moneyOut
            ? -Math.abs(moneyOut)
            : undefined;
      }
      if (!amount) throw new Error(t("The amount is empty or zero."));
      const fee = read("fee");
      if (fee && settings.feeMode === "separate") amount -= Math.abs(fee);
      const originalText = cell(row, "originalAmount"),
        originalCurrency = (
          cell(row, "originalCurrency") ||
          originalText.match(/[A-Za-z]{3}/)?.[0] ||
          (/\$/.test(originalText) ? "USD" : "")
        ).toUpperCase();
      const foreign = originalCurrency && originalCurrency !== currency;
      const original: OriginalPayment = {
        ...(foreign ? { currency: originalCurrency } : {}),
        ...(foreign && originalText
          ? { amount: read("originalAmount", originalCurrency) }
          : {}),
        ...(foreign && cell(row, "rate")
          ? { rate: cell(row, "rate").slice(0, 40) }
          : {}),
        ...(fee ? { fee: Math.abs(fee) } : {}),
      };
      const reference = cell(row, "reference").slice(0, 200),
        rowCurrency = cell(row, "currency").toUpperCase();
      const category = cell(row, "category");
      result.rows.push({
        line,
        title,
        ...(reference ? { reference } : {}),
        date,
        amount,
        category: TRANSACTION_CATEGORIES.some((c) => c === category)
          ? category
          : "Uncategorised",
        bankId: cell(row, "bankId").slice(0, 200),
        ...(Object.keys(original).length ? { original } : {}),
        ...(rowCurrency && rowCurrency !== currency
          ? {
              concern: t("This row is in {rowCurrency}, not {currency}.", {
                rowCurrency,
                currency,
              }),
              wrongCurrency: true,
            }
          : !settled
            ? { concern: t("The bank marks this row “{status}”.", { status }) }
            : {}),
      });
    } catch (error) {
      result.errors.push({ line, message: (error as Error).message });
    }
  });
  return result;
}

/** Everything the bank wrote that identifies a row when it has no ID. */
const fingerprint = (row: ImportRow) =>
  JSON.stringify([
    row.date,
    row.amount,
    row.title.toLowerCase().replace(/\s+/g, " "),
    row.original?.currency || "",
    row.original?.amount ?? "",
  ]);

/**
 * Identity of each row. The bank's ID wins. Without one, identical rows are
 * counted: the second ride at the same price on the same day is "#2", so both
 * are kept and importing the file again finds both.
 */
export function importKeys(rows: ImportRow[]) {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = row.bankId ? `id:${row.bankId}` : `row:${fingerprint(row)}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return row.bankId && count === 1 ? base : `${base}#${count}`;
  });
}

export type ImportDecision = "add" | "same" | "skip";
export interface PlannedRow {
  row: ImportRow;
  key: string;
  status: "new" | "duplicate" | "review";
  reason?: string;
  /** An existing transaction that is probably the same payment. */
  match?: Entry;
  /** The row cannot be added, only left out or matched. */
  blocked?: boolean;
}

const DAY = 86_400_000;
const daysApart = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** Decides what each row is. The browser previews it and the server repeats it. */
export function planImport(
  rows: ImportRow[],
  existing: Entry[],
  accountId: string,
): PlannedRow[] {
  const keys = importKeys(rows);
  const scheme = (key: string) => key.slice(0, key.indexOf(":"));
  const schemes = new Set(keys.map(scheme));
  const known = new Map<string, Entry>();
  const candidates = new Map<number, Entry[]>();
  for (const e of existing) {
    if (e.kind !== "transaction") continue;
    // A file mapped without its ID column has other keys, so compare by amount.
    if (e.importKey && schemes.has(scheme(e.importKey))) {
      if (e.accountId === accountId) known.set(e.importKey, e);
    } else if (!e.accountId || e.accountId === accountId)
      candidates.set(e.amount, [...(candidates.get(e.amount) || []), e]);
  }
  const used = new Set<string>();
  const first = new Map<string, ImportRow>();
  return rows.map((row, i) => {
    const key = keys[i],
      stored = known.get(key);
    if (stored) {
      const bank = (stored.data.imported as { amount?: number })?.amount;
      return row.bankId && bank !== undefined && bank !== row.amount
        ? {
            row,
            key,
            status: "review" as const,
            match: stored,
            blocked: true,
            reason: t(
              "The bank changed this transaction since you imported it. Edit the existing one if needed.",
            ),
          }
        : { row, key, status: "duplicate" as const };
    }
    if (row.bankId) {
      const earlier = first.get(row.bankId);
      if (earlier)
        return fingerprint(earlier) === fingerprint(row)
          ? { row, key, status: "duplicate" as const }
          : {
              row,
              key,
              status: "review" as const,
              reason: t("Another row in this file has the same bank ID."),
            };
      first.set(row.bankId, row);
    }
    if (row.concern)
      return {
        row,
        key,
        status: "review" as const,
        reason: row.concern,
        blocked: row.wrongCurrency,
      };
    const match = (candidates.get(row.amount) || []).find(
      (e) =>
        !used.has(e.id) &&
        // "Record payment" used today's date, which can be weeks late.
        daysApart(e.date, row.date) <= (e.data.invoiceId ? 45 : 3),
    );
    if (match) {
      used.add(match.id);
      return {
        row,
        key,
        status: "review" as const,
        match,
        reason: match.data.invoiceId
          ? t("You already recorded this invoice payment as “{title}”.", {
              title: match.title,
            })
          : t("Looks like “{title}” from {date}.", {
              title: match.title,
              date: match.date,
            }),
      };
    }
    return { row, key, status: "new" as const };
  });
}

export const importedTitle = ({ title, reference }: ImportRow) =>
  (reference ? `${title} • ${reference}` : title).slice(0, 240);

/** The stored form of a row, with the founder's supplier rules applied. */
export function importedTransaction(
  { row, key }: PlannedRow,
  rules: TransactionRule[],
  filename: string,
) {
  const rule = findRule(row.title, rules);
  return {
    title: importedTitle(row),
    date: row.date,
    amount: row.amount,
    category: rule?.category ?? row.category,
    scope: rule?.scope ?? ("unclear" as const),
    importKey: key,
    data: {
      method: "Imported",
      importFile: filename,
      // The reference varies between payments; the supplier does not.
      ...(row.reference ? { counterparty: row.title } : {}),
      // What the bank said, kept even if the transaction is edited later.
      imported: {
        date: row.date,
        amount: row.amount,
        title: importedTitle(row),
        ...(row.bankId ? { bankId: row.bankId } : {}),
      },
      ...(row.original ? { original: row.original } : {}),
    },
  };
}
