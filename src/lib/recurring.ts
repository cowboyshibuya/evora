import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  format,
  getDaysInMonth,
  parseISO,
} from "date-fns";
import type { Entry, Frequency, OriginalPayment, RecurringBill } from "./types";
import { supplierKey, supplierName } from "./classification";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
const shift = (date: string, days: number) =>
  iso(addDays(parseISO(date), days));

type Schedule = Pick<RecurringBill, "frequency" | "nextDate" | "anchorDay"> & {
  endDate?: string | null;
};
export const signed = ({
  amount,
  direction,
}: Pick<RecurringBill, "amount" | "direction">) =>
  direction === "in" ? amount : -amount;

const FREQUENCY: Record<
  Frequency,
  {
    /** Charges a year, so a monthly cost is amount × perYear ÷ 12. */
    perYear: number;
    months: number;
    gap: [number, number];
    /** Days a charge may move and still be the same charge. */
    window: number;
  }
> = {
  weekly: { perYear: 52, months: 0, gap: [6, 8], window: 2 },
  monthly: { perYear: 12, months: 1, gap: [26, 35], window: 5 },
  quarterly: { perYear: 4, months: 3, gap: [84, 98], window: 10 },
  yearly: { perYear: 1, months: 12, gap: [350, 380], window: 15 },
};

/** The nth date in a schedule. A bill on the 31st falls on the last day of short months. */
function scheduled(bill: Schedule, n: number) {
  const start = parseISO(bill.nextDate),
    { months } = FREQUENCY[bill.frequency];
  if (!months) return iso(addDays(start, 7 * n));
  const month = addMonths(
    new Date(start.getFullYear(), start.getMonth(), 1),
    months * n,
  );
  month.setDate(Math.min(bill.anchorDay, getDaysInMonth(month)));
  return n === 0 ? bill.nextDate : iso(month);
}

export function occurrences(bill: Schedule, from: string, until: string) {
  const dates: string[] = [],
    to = bill.endDate && bill.endDate < until ? bill.endDate : until;
  for (let n = 0; n < 5000; n++) {
    const date = scheduled(bill, n);
    if (date > to) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/** The first date on or after a day. Null when it ends before then. */
export function nextOccurrence(bill: Schedule, from: string) {
  for (let n = 0; n < 5000; n++) {
    const date = scheduled(bill, n);
    if (bill.endDate && date > bill.endDate) return null;
    if (date >= from) return date;
  }
  return null;
}

/**
 * The schedule a transaction starts when it is set to repeat. The transaction is
 * the first payment, so the next one is a period later. Dates already past are
 * skipped: nobody said a payment was due then.
 */
export function repeatFrom(date: string, frequency: Frequency, today: string) {
  const anchorDay = Number(date.slice(8)),
    start = { frequency, nextDate: date, anchorDay },
    after = shift(date, 1);
  return {
    nextDate: nextOccurrence(start, after > today ? after : today)!,
    anchorDay,
  };
}

/** Total monthly cost, rounded once: yearly bills count one twelfth. */
export function monthlyCost(
  bills: Pick<RecurringBill, "amount" | "frequency">[],
) {
  return Math.round(
    bills.reduce((s, b) => s + b.amount * FREQUENCY[b.frequency].perYear, 0) /
      12,
  );
}

const size = (e: Entry) => Math.abs(e.amount);
const near = (a: number, b: number, share: number) =>
  Math.abs(a - b) <= Math.max(a, b) * share;

export interface BillProposal {
  match: string;
  supplier: string;
  direction: RecurringBill["direction"];
  amount: number;
  frequency: Frequency;
  nextDate: string;
  anchorDay: number;
  scope: Entry["scope"];
  foreignCurrency: string;
  isNew: boolean;
  transactions: Entry[];
}

/**
 * The latest run of evenly spaced charges. Older irregular charges are ignored,
 * because a supplier can move from one-off payments to a monthly plan.
 */
function regularRun(charges: Entry[]) {
  for (const frequency of Object.keys(FREQUENCY) as Frequency[]) {
    const [min, max] = FREQUENCY[frequency].gap;
    let start = charges.length - 1;
    while (start > 0) {
      const gap = differenceInCalendarDays(
        parseISO(charges[start].date),
        parseISO(charges[start - 1].date),
      );
      if (gap < min || gap > max) break;
      start--;
    }
    const run = charges.slice(start),
      needed = frequency === "weekly" ? 4 : 2;
    // Two charges are weak evidence, so their amounts must be close.
    if (
      run.length >= needed &&
      (run.length > 2 || near(size(run[0]), size(run[1]), 0.1))
    )
      return { frequency, run };
  }
}

/** Repeating money that is not already confirmed. The founder confirms each one. */
export function detectRecurring(
  entries: Entry[],
  bills: RecurringBill[],
  today: string,
): BillProposal[] {
  const suppliers = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.kind !== "transaction" || !e.amount || e.scope === "transfer")
      continue;
    // Money you put in is not income to expect.
    if (e.amount > 0 && e.scope === "personal") continue;
    const key = `${e.amount > 0 ? "in" : "out"}:${supplierKey(supplierName(e))}`;
    suppliers.set(key, [...(suppliers.get(key) || []), e]);
  }
  const proposals: BillProposal[] = [];
  for (const [key, all] of suppliers) {
    const direction = key.startsWith("in:") ? "in" : "out",
      match = key.slice(direction.length + 1);
    all.sort((a, b) => a.date.localeCompare(b.date));
    // One supplier can charge for two things. Try all charges together, which
    // follows price changes, then try each group of similar amounts.
    const clusters: Entry[][] = [];
    for (const e of all) {
      const cluster = clusters.find((c) => near(size(c.at(-1)!), size(e), 0.1));
      if (cluster) cluster.push(e);
      else clusters.push([e]);
    }
    const steady = all.every(
      (e, i) => !i || near(size(all[i - 1]), size(e), 0.5),
    );
    for (const group of steady && regularRun(all) ? [all] : clusters) {
      const regular = regularRun(group);
      if (!regular) continue;
      const { frequency, run: charges } = regular,
        last = charges.at(-1)!,
        original = last.data.original as OriginalPayment | undefined;
      if (
        bills.some(
          (b) =>
            b.match === match &&
            b.direction === direction &&
            charges.some((e) => near(b.amount, size(e), 0.1)),
        )
      )
        continue;
      const anchorDay = Math.max(
        ...charges.slice(-3).map((e) => Number(e.date.slice(8))),
      );
      const day =
        anchorDay - Number(last.date.slice(8)) > 3
          ? Number(last.date.slice(8))
          : anchorDay;
      const nextDate = scheduled(
        { frequency, nextDate: last.date, anchorDay: day },
        1,
      );
      // Nothing for half a period after the due date: it has probably stopped.
      const period = 365 / FREQUENCY[frequency].perYear;
      if (shift(nextDate, Math.round(period / 2)) < today) continue;
      proposals.push({
        match,
        supplier: supplierName(last),
        direction,
        amount: size(last),
        frequency,
        nextDate,
        anchorDay: day,
        scope: last.scope,
        foreignCurrency: original?.currency || "",
        isNew: charges[0].date >= shift(today, -95),
        transactions: charges,
      });
    }
  }
  return proposals.sort(
    (a, b) => a.nextDate.localeCompare(b.nextDate) || b.amount - a.amount,
  );
}

/**
 * Transactions that belong to a repeating item: the ones linked to it, then the
 * same name and direction with the closest confirmed amount.
 */
export function billCharges(
  bill: RecurringBill,
  bills: RecurringBill[],
  entries: Entry[],
) {
  const siblings = bills.filter(
    (b) =>
      b.match === bill.match &&
      b.direction === bill.direction &&
      b.status === "confirmed",
  );
  const known = new Set(bills.map((b) => b.id));
  return entries
    .filter(
      (e) =>
        e.kind === "transaction" &&
        e.amount > 0 === (bill.direction === "in") &&
        e.scope !== "transfer" &&
        (known.has(String(e.data.repeatId))
          ? e.data.repeatId === bill.id
          : supplierKey(supplierName(e)) === bill.match &&
            near(size(e), bill.amount, 0.5) &&
            siblings.every(
              (b) =>
                Math.abs(b.amount - size(e)) >= Math.abs(bill.amount - size(e)),
            )),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface BillStatus {
  bill: RecurringBill;
  charges: Entry[];
  /** Scheduled dates without a charge, up to the end of the requested window. */
  unpaid: string[];
  /** Null once it has ended. */
  nextDue: string | null;
  missed: string | null;
  increase: { from: number; to: number; date: string; currency: string } | null;
}

export function billStatus(
  bill: RecurringBill,
  bills: RecurringBill[],
  entries: Entry[],
  today: string,
  until: string,
): BillStatus {
  const { window } = FREQUENCY[bill.frequency];
  const charges = billCharges(bill, bills, entries);
  const used = new Set<string>();
  const unpaid = occurrences(bill, "", until).filter((date) => {
    const charge = charges.find(
      (e) =>
        !used.has(e.id) &&
        // A payment recorded for a given date can be early or late.
        (e.data.repeatDate
          ? e.data.repeatDate === date
          : e.date >= shift(date, -window) && e.date <= shift(date, window)),
    );
    if (charge) used.add(charge.id);
    return !charge;
  });
  // A charge is only missing if the list reaches past the day it was due.
  const covered = entries.reduce(
    (d, e) =>
      e.kind === "transaction" && e.accountId && e.date > d && e.date <= today
        ? e.date
        : d,
    "",
  );
  const missed =
    unpaid.filter((date) => shift(date, window) < covered).at(-1) ?? null;
  return {
    bill,
    charges,
    unpaid,
    nextDue:
      unpaid.find((date) => date >= shift(today, -window)) ??
      nextOccurrence(bill, today),
    missed,
    increase: priceIncrease(bill, charges),
  };
}

function priceIncrease(
  bill: RecurringBill,
  charges: Entry[],
): BillStatus["increase"] {
  if (bill.direction === "in") return null;
  const last = charges.at(-1),
    before = charges.at(-2);
  if (!last) return null;
  const original = last.data.original as OriginalPayment | undefined,
    previous = before?.data.original as OriginalPayment | undefined;
  // Compare what the supplier charged, so an exchange rate is not a price rise.
  if (
    original?.currency &&
    original.amount &&
    previous?.amount &&
    previous.currency === original.currency
  ) {
    const from = Math.abs(previous.amount),
      to = Math.abs(original.amount);
    return to > from
      ? { from, to, date: last.date, currency: original.currency }
      : null;
  }
  const to = -last.amount;
  const fixed =
    !bill.foreignCurrency &&
    charges.slice(0, -1).every((e) => -e.amount === bill.amount);
  return to > bill.amount && (fixed || !near(to, bill.amount, 0.05))
    ? { from: bill.amount, to, date: last.date, currency: "" }
    : null;
}
