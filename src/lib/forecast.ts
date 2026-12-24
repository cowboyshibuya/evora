import { addDays, format, parseISO } from "date-fns";
import type {
  Certainty,
  Entry,
  Payout,
  PlannedItem,
  RecurringBill,
} from "./types";
import { isOutstandingInvoice } from "./invoices";
import { billStatus } from "./recurring";
import { supplierKey } from "./classification";
import { shortDate } from "./utils";

export const FORECAST_DAYS = 90;
const shift = (date: string, days: number) =>
  format(addDays(parseISO(date), days), "yyyy-MM-dd");

export interface ForecastItem {
  id: string;
  sourceId: string;
  source: "bill" | "invoice" | "planned" | "payout";
  title: string;
  /** Signed minor units: negative is money out. */
  amount: number;
  date: string;
  certainty: Certainty;
  note?: string;
}

/**
 * Every known future movement. Late money in becomes "possible", so it cannot
 * prop up the forecast. Late money out is due today.
 */
export function forecastItems({
  entries,
  bills,
  planned,
  payouts = [],
  currency = "EUR",
  confirmedOn,
  today,
  days = FORECAST_DAYS,
}: {
  entries: Entry[];
  bills: RecurringBill[];
  planned: PlannedItem[];
  payouts?: Payout[];
  currency?: string;
  /** Bills due up to this date are already in the bank's figure. */
  confirmedOn: string | null;
  today: string;
  days?: number;
}): ForecastItem[] {
  const end = shift(today, days),
    items: ForecastItem[] = [];
  for (const e of entries.filter(isOutstandingInvoice)) {
    const payable = e.data.direction === "payable",
      due = String(e.data.expectedDate || e.date),
      late = due < today;
    items.push({
      id: `invoice:${e.id}`,
      sourceId: e.id,
      source: "invoice",
      title: `${e.data.client} · ${e.data.number}`,
      amount: payable ? -e.amount : e.amount,
      date: late ? today : due,
      certainty: payable ? "certain" : late ? "possible" : "expected",
      ...(late
        ? {
            note: payable
              ? `Was due on ${shortDate(due)}.`
              : `Was due on ${shortDate(due)}. Set a new expected date to count it.`,
          }
        : {}),
    });
  }
  const supplierBills = items.filter((i) => i.amount < 0);
  for (const bill of bills) {
    if (bill.status !== "confirmed") continue;
    const status = billStatus(bill, bills, entries, today, end);
    for (const date of status.unpaid) {
      const due = date < today ? today : date;
      if (date < today && date <= (confirmedOn || "")) continue;
      // A supplier invoice for the same charge is the same money.
      if (
        supplierBills.some((i) => {
          const invoice = entries.find((e) => e.id === i.sourceId)!;
          return (
            supplierKey(String(invoice.data.client)) === bill.match &&
            Math.abs(-i.amount - bill.amount) <= bill.amount * 0.05 &&
            i.date >= shift(date, -10) &&
            i.date <= shift(date, 10)
          );
        })
      )
        continue;
      items.push({
        id: `bill:${bill.id}:${date}`,
        sourceId: bill.id,
        source: "bill",
        title: bill.supplier,
        amount: -bill.amount,
        date: due,
        certainty: bill.foreignCurrency ? "expected" : "certain",
        ...(bill.foreignCurrency
          ? {
              note: `Billed in ${bill.foreignCurrency}, so the amount can move.`,
            }
          : date < today
            ? { note: `Was due on ${shortDate(date)}.` }
            : {}),
      });
    }
  }
  // Stripe has sent these and the bank has not received them yet.
  const onTheWay = payouts.filter(
    (p) =>
      ["pending", "in_transit"].includes(p.status) && p.currency === currency,
  );
  for (const p of onTheWay)
    items.push({
      id: `payout:${p.id}`,
      sourceId: p.id,
      source: "payout",
      title: "Stripe payout",
      amount: p.amount,
      date: p.arrivalDate < today ? today : p.arrivalDate,
      certainty: "expected",
      note: "On its way from Stripe.",
    });
  for (const p of planned) {
    // The founder's own estimate of a payout Stripe has now sent.
    if (
      p.type === "payout" &&
      onTheWay.some(
        (o) =>
          o.amount === p.amount &&
          o.arrivalDate >= shift(p.date, -7) &&
          o.arrivalDate <= shift(p.date, 7),
      )
    )
      continue;
    const late = p.date < today;
    items.push({
      id: `planned:${p.id}`,
      sourceId: p.id,
      source: "planned",
      title: p.title,
      amount: p.amount,
      date: late ? today : p.date,
      // A refund is only possible until the money is in the bank.
      certainty:
        p.type === "refund" || (late && p.amount > 0)
          ? "possible"
          : p.certainty,
      ...(late ? { note: `Was expected on ${shortDate(p.date)}.` } : {}),
    });
  }
  return items
    .filter((i) => i.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
}

export interface Forecast {
  days: { date: string; balance: number }[];
  lowest: { date: string; balance: number };
  /** The largest payment out on the lowest day. */
  cause?: ForecastItem;
  /** First day below zero. Null when the money lasts the whole window. */
  runsOutOn: string | null;
  /** Certain and expected items, which make the line. */
  counted: ForecastItem[];
  possible: ForecastItem[];
}

/** Day-by-day balance at the end of each day, from certain and expected items. */
export function buildForecast(
  start: number,
  items: ForecastItem[],
  today: string,
  days = FORECAST_DAYS,
): Forecast {
  const counted = items.filter((i) => i.certainty !== "possible");
  let balance = start;
  const series = Array.from({ length: days + 1 }, (_, n) => {
    const date = shift(today, n);
    balance += counted.reduce(
      (s, i) => (i.date === date ? s + i.amount : s),
      0,
    );
    return { date, balance };
  });
  const lowest = series.reduce((low, day) =>
    day.balance < low.balance ? day : low,
  );
  return {
    days: series,
    lowest,
    cause: counted.find((i) => i.date === lowest.date && i.amount < 0),
    runsOutOn: series.find((day) => day.balance < 0)?.date ?? null,
    counted,
    possible: items.filter((i) => i.certainty === "possible"),
  };
}
