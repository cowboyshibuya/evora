import { addDays, format, parseISO } from "date-fns";
import type { Entry } from "./types";
import type { CashPosition } from "./cash";
import type { Forecast } from "./forecast";
import type { BillStatus } from "./recurring";
import { isOutstandingInvoice } from "./invoices";
import { unclearSuppliers } from "./classification";
import { money, shortDate } from "./utils";

export const CHECK_BALANCE_DAYS = 7;
export interface WeeklyAction {
  id: string;
  title: string;
  reason: string;
  target: { page: "cash" | "bills" | "transactions" } | { entry: Entry };
}

/** At most three actions, most urgent first. Each names an amount and a date. */
export function weeklyActions({
  position,
  forecast,
  bills,
  entries,
  today,
  currency = "EUR",
}: {
  position: CashPosition;
  forecast: Forecast | null;
  bills: BillStatus[];
  entries: Entry[];
  today: string;
  currency?: string;
}): WeeklyAction[] {
  const actions: WeeklyAction[] = [];
  const amount = (minor: number) => money(Math.abs(minor), currency);
  if (forecast?.runsOutOn)
    actions.push({
      id: "shortfall",
      title: `Find ${amount(forecast.lowest.balance)} before ${shortDate(forecast.runsOutOn)}`,
      reason: `Known bills take the account below zero that day. The lowest point is ${money(forecast.lowest.balance, currency)} on ${shortDate(forecast.lowest.date)}.`,
      target: { page: "cash" },
    });
  for (const { account, check, difference } of position.accounts)
    if (check && difference)
      actions.push({
        id: `difference:${account.id}`,
        title: `Explain ${amount(difference)} in ${account.name}`,
        reason: `The bank showed ${money(check.balance, currency)} on ${shortDate(check.date)}, which is ${difference < 0 ? "less" : "more"} than your transactions add up to.`,
        target: { page: "cash" },
      });
  const late = entries
    .filter(
      (e) =>
        isOutstandingInvoice(e) &&
        String(e.data.expectedDate || e.date) < today,
    )
    .sort((a, b) => b.amount - a.amount);
  for (const e of late)
    actions.push(
      e.data.direction === "payable"
        ? {
            id: `pay:${e.id}`,
            title: `Pay ${e.data.client} ${amount(e.amount)}`,
            reason: `It was due on ${shortDate(e.date)}.`,
            target: { entry: e },
          }
        : {
            id: `collect:${e.id}`,
            title: `Ask ${e.data.client} for ${amount(e.amount)}`,
            reason: `Payment was due on ${shortDate(e.date)}. The forecast does not count it until you set a new date.`,
            target: { entry: e },
          },
    );
  const stale = position.accounts.find(
    ({ check }) =>
      check &&
      check.date <
        format(addDays(parseISO(today), -CHECK_BALANCE_DAYS), "yyyy-MM-dd"),
  );
  if (stale)
    actions.push({
      id: "confirm",
      title: `Check the balance of ${stale.account.name}`,
      reason: `The last figure is ${money(stale.check!.balance, currency)} from ${shortDate(stale.check!.date)}.`,
      target: { page: "cash" },
    });
  for (const { bill, increase, missed } of bills) {
    if (increase)
      actions.push({
        id: `increase:${bill.id}`,
        title: `Decide whether ${bill.supplier} is still worth it`,
        reason: `It went from ${money(increase.from, increase.currency || currency)} to ${money(increase.to, increase.currency || currency)} on ${shortDate(increase.date)}.`,
        target: { page: "bills" },
      });
    if (missed && bill.direction === "in")
      actions.push({
        id: `missed:${bill.id}`,
        title: `Ask ${bill.supplier} for ${amount(bill.amount)}`,
        reason: `It was due on ${shortDate(missed)} and no payment was found.`,
        target: { page: "bills" },
      });
    else if (missed)
      actions.push({
        id: `missed:${bill.id}`,
        title: `Check why ${bill.supplier} did not charge ${amount(bill.amount)}`,
        reason: `It was due on ${shortDate(missed)}. A failed payment can stop the service.`,
        target: { page: "bills" },
      });
  }
  const groups = unclearSuppliers(entries),
    unclear = groups.flatMap((g) => g.entries);
  if (unclear.length)
    actions.push({
      id: "classify",
      title: `Classify ${unclear.length} ${unclear.length === 1 ? "transaction" : "transactions"} worth ${amount(groups.reduce((s, g) => s + g.size, 0))}`,
      reason: `The oldest is from ${shortDate(unclear.map((e) => e.date).sort()[0])}. Until then they are left out of business costs.`,
      target: { page: "transactions" },
    });
  return actions.slice(0, 3);
}
