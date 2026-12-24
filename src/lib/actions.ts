import { plural, t } from "./i18n";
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
      title: t("Find {value} before {date}", {
        value: amount(forecast.lowest.balance),
        date: shortDate(forecast.runsOutOn),
      }),
      reason: t(
        "Known bills take the account below zero that day. The lowest point is {amount} on {date}.",
        {
          amount: money(forecast.lowest.balance, currency),
          date: shortDate(forecast.lowest.date),
        },
      ),
      target: { page: "cash" },
    });
  for (const { account, check, difference } of position.accounts)
    if (check && difference)
      actions.push({
        id: `difference:${account.id}`,
        title: t("Explain {value} in {name}", {
          value: amount(difference),
          name: account.name,
        }),
        reason: t(
          difference < 0
            ? "The bank showed {amount} on {date}, which is less than your transactions add up to."
            : "The bank showed {amount} on {date}, which is more than your transactions add up to.",
          {
            amount: money(check.balance, currency),
            date: shortDate(check.date),
          },
        ),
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
            title: t("Pay {client} {value}", {
              client: e.data.client,
              value: amount(e.amount),
            }),
            reason: t("It was due on {date}.", { date: shortDate(e.date) }),
            target: { entry: e },
          }
        : {
            id: `collect:${e.id}`,
            title: t("Ask {client} for {value}", {
              client: e.data.client,
              value: amount(e.amount),
            }),
            reason: t(
              "Payment was due on {date}. The forecast does not count it until you set a new date.",
              { date: shortDate(e.date) },
            ),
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
      title: t("Check the balance of {name}", { name: stale.account.name }),
      reason: t("The last figure is {amount} from {date}.", {
        amount: money(stale.check!.balance, currency),
        date: shortDate(stale.check!.date),
      }),
      target: { page: "cash" },
    });
  for (const { bill, increase, missed } of bills) {
    if (increase)
      actions.push({
        id: `increase:${bill.id}`,
        title: t("Decide whether {supplier} is still worth it", {
          supplier: bill.supplier,
        }),
        reason: t("It went from {amount} to {amount2} on {date}.", {
          amount: money(increase.from, increase.currency || currency),
          amount2: money(increase.to, increase.currency || currency),
          date: shortDate(increase.date),
        }),
        target: { page: "bills" },
      });
    if (missed && bill.direction === "in")
      actions.push({
        id: `missed:${bill.id}`,
        title: t("Ask {supplier} for {value}", {
          supplier: bill.supplier,
          value: amount(bill.amount),
        }),
        reason: t("It was due on {date} and no payment was found.", {
          date: shortDate(missed),
        }),
        target: { page: "bills" },
      });
    else if (missed)
      actions.push({
        id: `missed:${bill.id}`,
        title: t("Check why {supplier} did not charge {value}", {
          supplier: bill.supplier,
          value: amount(bill.amount),
        }),
        reason: t(
          "It was due on {date}. A failed payment can stop the service.",
          { date: shortDate(missed) },
        ),
        target: { page: "bills" },
      });
  }
  const groups = unclearSuppliers(entries),
    unclear = groups.flatMap((g) => g.entries);
  if (unclear.length)
    actions.push({
      id: "classify",
      title: plural(
        unclear.length,
        "Classify {count} transaction worth {amount}",
        "Classify {count} transactions worth {amount}",
        { amount: amount(groups.reduce((s, g) => s + g.size, 0)) },
      ),
      reason: t(
        "The oldest is from {date}. Until then they are left out of business costs.",
        { date: shortDate(unclear.map((e) => e.date).sort()[0]) },
      ),
      target: { page: "transactions" },
    });
  return actions.slice(0, 3);
}
