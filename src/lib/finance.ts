import { clientLocale, dateLocale } from "./i18n";
import {
  addMonths,
  eachMonthOfInterval,
  endOfMonth,
  format,
  startOfMonth,
} from "date-fns";
import type { Entry, Scope } from "./types";

const total = (entries: Entry[]) => entries.reduce((s, e) => s + e.amount, 0);

/**
 * Business income and costs for a period. Personal money, transfers and
 * unclear transactions are reported beside them and never mixed in.
 */
export function summarize(records: Entry[], from = "", to = "") {
  const transactions = records.filter(
    (e) =>
      e.kind === "transaction" &&
      (!from || e.date >= from) &&
      (!to || e.date <= to),
  );
  const split = (scope: Scope) => {
    const entries = transactions.filter((e) => e.scope === scope),
      moneyIn = entries.filter((e) => e.amount > 0),
      moneyOut = entries.filter((e) => e.amount < 0);
    return {
      entries,
      moneyIn,
      moneyOut,
      in: total(moneyIn),
      out: total(moneyOut) ? -total(moneyOut) : 0,
    };
  };
  const business = split("business");
  return {
    income: business.in,
    expenses: business.out,
    net: business.in - business.out,
    count: transactions.length,
    transactions,
    business,
    personal: split("personal"),
    transfer: split("transfer"),
    unclear: split("unclear"),
  };
}
export function monthlySeries(records: Entry[], months = 6) {
  const now = new Date();
  return eachMonthOfInterval({
    start: startOfMonth(addMonths(now, -months + 1)),
    end: startOfMonth(now),
  }).map((date) => {
    const summary = summarize(
      records,
      format(date, "yyyy-MM-dd"),
      format(endOfMonth(date), "yyyy-MM-dd"),
    );
    // A month without transactions is unknown, which is not the same as €0.
    const known = summary.count > 0;
    return {
      month: format(date, "MMM", { locale: dateLocale(clientLocale()) }),
      income: known ? summary.income / 100 : null,
      expenses: known ? summary.expenses / 100 : null,
    };
  });
}
export function categoryTotals(records: Entry[], from = "", to = "") {
  const grouped: Record<string, number> = {};
  for (const entry of records)
    if (
      entry.kind === "transaction" &&
      entry.scope === "business" &&
      entry.amount < 0 &&
      (!from || entry.date >= from) &&
      (!to || entry.date <= to)
    )
      grouped[entry.category] = (grouped[entry.category] || 0) - entry.amount;
  return Object.entries(grouped)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);
}
