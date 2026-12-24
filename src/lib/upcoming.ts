import { addDays, format, parseISO } from "date-fns";
import type { Entry, FinanceWorkspace } from "./types";
import { cashPosition } from "./cash";
import { buildForecast, forecastItems, type ForecastItem } from "./forecast";
import { billCharges } from "./recurring";

/** Every known future movement of a company. */
export function upcomingItems(
  workspace: FinanceWorkspace,
  confirmedOn: string | null,
  today: string,
  days?: number,
) {
  return forecastItems({
    entries: workspace.entries,
    bills: workspace.bills,
    planned: workspace.planned,
    payouts: workspace.payouts,
    currency: workspace.company?.currency,
    confirmedOn,
    today,
    days,
  });
}

/** Money in and out. Possible items are kept apart: they may never happen. */
export function expectedTotals(items: ForecastItem[]) {
  const counted = items.filter((i) => i.certainty !== "possible"),
    moneyIn = counted.filter((i) => i.amount > 0),
    moneyOut = counted.filter((i) => i.amount < 0),
    sum = (list: ForecastItem[]) => list.reduce((s, i) => s + i.amount, 0);
  return {
    moneyIn,
    moneyOut,
    possible: items.filter((i) => i.certainty === "possible"),
    in: sum(moneyIn),
    out: -sum(moneyOut),
    net: sum(counted),
  };
}

/** What is coming, month by month, with the balance each month should end on. */
export function upcomingView(
  workspace: FinanceWorkspace,
  today: string,
  days: number,
) {
  const position = cashPosition(
      workspace.accounts,
      workspace.entries,
      workspace.checks,
      today,
    ),
    items = upcomingItems(workspace, position.confirmedOn, today, days),
    forecast =
      position.current === null
        ? null
        : buildForecast(position.current, items, today, days);
  const months = [...new Set(items.map((i) => i.date.slice(0, 7)))].map(
    (month) => {
      const inMonth = items.filter((i) => i.date.startsWith(month)),
        last = forecast?.days.filter((d) => d.date.startsWith(month)).at(-1);
      return {
        month,
        items: inMonth,
        ...expectedTotals(inMonth),
        /** Null when the bank balance is not confirmed. */
        end: last ?? null,
      };
    },
  );
  return { items, months, ...expectedTotals(items) };
}

const projectKey = (name: string) => name.trim().toLowerCase();

/** The project of a transaction: its own, its invoice's or its repeating item's. */
function projectOf(workspace: FinanceWorkspace) {
  const { entries, bills } = workspace,
    fromBill = new Map<string, string>();
  for (const bill of bills)
    if (bill.project)
      for (const e of billCharges(bill, bills, entries))
        fromBill.set(e.id, bill.project);
  const invoices = new Map(
    entries.filter((e) => e.kind === "invoice").map((e) => [e.id, e]),
  );
  return (e: Entry) =>
    String(
      e.data.project ||
        invoices.get(String(e.data.invoiceId))?.data.project ||
        fromBill.get(e.id) ||
        "",
    ).trim();
}

/** Each project: what it has moved so far and what is still to come. */
export function projectTotals(workspace: FinanceWorkspace, today: string) {
  const { items } = upcomingView(workspace, today, 365),
    nameOf = projectOf(workspace),
    projects = new Map<
      string,
      { name: string; entries: Entry[]; items: ForecastItem[] }
    >();
  const project = (name: string) => {
    const key = projectKey(name),
      found = projects.get(key) ?? { name, entries: [], items: [] };
    projects.set(key, found);
    return found;
  };
  for (const e of workspace.entries) {
    if (e.kind !== "transaction" || e.scope === "transfer") continue;
    const name = nameOf(e);
    if (name) project(name).entries.push(e);
  }
  for (const i of items) if (i.project) project(i.project).items.push(i);
  return [...projects.values()]
    .map(({ name, entries, items }) => {
      const received = entries.reduce((s, e) => s + Math.max(0, e.amount), 0),
        spent = entries.reduce((s, e) => s + Math.max(0, -e.amount), 0),
        ahead = expectedTotals(items);
      return {
        name,
        entries,
        items,
        received,
        spent,
        toReceive: ahead.in,
        toSpend: ahead.out,
        /** Everything so far and everything counted ahead. */
        result: received - spent + ahead.net,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
export type ProjectTotal = ReturnType<typeof projectTotals>[number];

/** Project names in use, for suggestions. */
export function projectNames({
  entries,
  planned,
  bills,
}: Pick<FinanceWorkspace, "entries" | "planned" | "bills">) {
  const names = new Map<string, string>();
  for (const name of [
    ...entries.map((e) => String(e.data.project || "")),
    ...planned.map((p) => p.project),
    ...bills.map((b) => b.project),
  ])
    if (name.trim() && !names.has(projectKey(name)))
      names.set(projectKey(name), name.trim());
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export const daysFrom = (date: string, days: number) =>
  format(addDays(parseISO(date), days), "yyyy-MM-dd");
