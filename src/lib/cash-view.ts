import { addDays, format, parseISO } from "date-fns";
import type { Entry, FinanceWorkspace } from "./types";
import { cashPosition, directorLoan, freeToSpend, runway } from "./cash";
import { weeklyActions } from "./actions";
import { buildForecast, FORECAST_DAYS } from "./forecast";
import { upcomingItems } from "./upcoming";
import { billStatus, detectRecurring } from "./recurring";
import {
  matchPayouts,
  monthlyAmount,
  movementByMonth,
  recurringRevenue,
} from "./revenue";
import { spendingRules, type RuleContext } from "./spending";
import { shortDate } from "./utils";

/** How a figure was reached. Shown in words beside every opened number. */
export interface Explanation {
  title: string;
  basis: "fact" | "estimate";
  formula: string;
  lines: { label: string; amount: number; note?: string }[];
  transactions?: Entry[];
  /** What is left out, or what is needed when the figure is unknown. */
  note?: string;
}

export const longDate = (date: string) => shortDate(date, "d MMMM yyyy");

/** One calculation of the cash figures, shared by every screen. */
export function cashView(workspace: FinanceWorkspace, today: string) {
  const { accounts, checks, entries, company, plans, payouts } = workspace,
    currency = company?.currency ?? "EUR",
    revenue = recurringRevenue(plans, currency, today);
  const position = cashPosition(accounts, entries, checks, today),
    free = freeToSpend(
      position.confirmed,
      workspace.bills,
      today,
      plans,
      currency,
      company?.taxReserve ?? null,
    ),
    items = upcomingItems(workspace, position.confirmedOn, today),
    forecast =
      position.current === null
        ? null
        : buildForecast(position.current, items, today),
    end = format(addDays(parseISO(today), FORECAST_DAYS), "yyyy-MM-dd"),
    repeating = workspace.bills
      .filter((b) => b.status === "confirmed")
      .map((b) => billStatus(b, workspace.bills, entries, today, end))
      .sort((a, b) => (a.nextDue ?? "").localeCompare(b.nextDue ?? "")),
    active = repeating.filter((b) => b.nextDue),
    bills = active.filter((b) => b.bill.direction === "out"),
    income = active.filter((b) => b.bill.direction === "in"),
    loan = directorLoan(
      entries,
      company?.directorLoanOpening ?? null,
      company?.directorLoanDate ?? null,
    );
  const missingBalance = !accounts.length
    ? "Add a bank account and the balance your bank shows."
    : `Confirm the balance of ${position.unconfirmed.map((a) => a.name).join(", ")}.`;
  const explain = {
    cash: {
      title: "Cash in the bank",
      basis: "fact",
      formula: "The balance your bank showed when you last confirmed it.",
      lines: position.accounts
        .filter((r) => r.check)
        .map((r) => ({
          label: r.account.name,
          amount: r.check!.balance,
          note: `Confirmed for ${longDate(r.check!.date)}`,
        })),
      note: position.confirmed === null ? missingBalance : undefined,
    },
    free: {
      title: "Free to spend",
      basis: "estimate",
      formula:
        "Confirmed cash − service you still owe − money set aside for yearly bills − tax set aside.",
      lines:
        position.confirmed === null
          ? []
          : [
              { label: "Confirmed cash", amount: position.confirmed },
              ...(free.prepaid.amount
                ? [
                    {
                      label: "Money you’ve been paid for work you still owe",
                      amount: -free.prepaid.amount,
                      note: "Deferred revenue",
                    },
                  ]
                : []),
              ...(free.tax
                ? [{ label: "Tax set aside", amount: -free.tax }]
                : []),
              ...free.reserves.map((r) => ({
                label: `Set aside for ${r.bill.supplier}`,
                amount: -r.amount,
                note: "One twelfth of the yearly bill for each month started",
              })),
            ],
      note:
        position.confirmed === null
          ? missingBalance
          : free.missing.length
            ? `Not included yet: ${free.missing.join(", and ")}. The real figure may be lower.`
            : undefined,
    },
    lowest: {
      title: `Lowest point in the next ${FORECAST_DAYS} days`,
      basis: "estimate",
      formula:
        "Today’s balance plus every certain and expected item up to that day. Possible items are left out.",
      lines: forecast
        ? [
            {
              label: "Balance today",
              amount: position.current!,
              note: "Confirmed cash plus transactions recorded since",
            },
            ...forecast.counted
              .filter((i) => i.date <= forecast.lowest.date)
              .map((i) => ({
                label: i.title,
                amount: i.amount,
                note: [shortDate(i.date), i.certainty, i.note]
                  .filter(Boolean)
                  .join(" · "),
              })),
          ]
        : [],
      note: forecast ? undefined : missingBalance,
    },
    mrr: {
      title: "Monthly recurring revenue",
      basis: "estimate",
      formula:
        "Active monthly plans + longer plans ÷ their months, before tax and payment fees. It is not cash received.",
      lines: revenue.plans.map((p) => ({
        label: p.customer,
        amount: monthlyAmount(p, today),
        note: p.late ? "The last payment failed" : undefined,
      })),
      note: plans.length
        ? undefined
        : "Connect Stripe or add your customers’ plans on the Revenue page.",
    },
    average: {
      title: "Average price a month",
      basis: "estimate",
      formula: "Monthly recurring revenue ÷ paying customers.",
      lines: [{ label: "Monthly recurring revenue", amount: revenue.amount }],
      note: `${revenue.customers} paying customers today.`,
    },
    largest: {
      title: "Largest customer a month",
      basis: "estimate",
      formula: "The customer with the highest monthly amount today.",
      lines: revenue.largest
        ? [
            {
              label: revenue.largest.customer,
              amount: revenue.largest.amount,
              note: `${revenue.largest.percent}% of recurring revenue`,
            },
          ]
        : [],
      note: revenue.largest ? undefined : "There is no active plan.",
    },
    prepaid: {
      title: "Money you’ve been paid for work you still owe",
      basis: "estimate",
      formula:
        "For each plan paid ahead, the payment minus an equal share for every month finished. Accountants call it deferred revenue.",
      lines: free.prepaid.owed.map((o) => ({
        label: o.plan.customer,
        amount: o.amount,
        note: `${o.monthsLeft} months left, until ${longDate(o.term.to)}${o.plan.source === "manual" ? ". Assumes the renewal was paid" : ""}`,
      })),
      note: plans.length
        ? undefined
        : "Connect Stripe or add your customers’ plans on the Revenue page.",
    },
    loan: {
      title: "Director’s loan",
      basis: "fact",
      formula:
        "Starting balance + money you put in − personal spending from company accounts.",
      lines: [
        ...(company?.directorLoanOpening != null
          ? [
              {
                label: "Starting balance",
                amount: company.directorLoanOpening,
                note: longDate(company.directorLoanDate!),
              },
            ]
          : []),
        { label: "Money you put in", amount: loan.contributed },
        { label: "Personal spending", amount: -loan.spent },
      ],
      transactions: loan.transactions,
      note:
        loan.balance === null
          ? "Enter the starting balance to see what is owed. Your accountant will have it."
          : undefined,
    },
  } satisfies Record<string, Explanation>;
  return {
    position,
    free,
    items,
    forecast,
    bills,
    /** Repeating money in. */
    income,
    /** Repeating items that stopped or reached their last date. */
    ended: [
      ...repeating.filter((b) => !b.nextDue).map((b) => b.bill),
      ...workspace.bills.filter((b) => b.status === "cancelled"),
    ],
    loan,
    explain,
    revenue,
    movement: movementByMonth(plans, currency, today),
    payoutMatches: matchPayouts(payouts, entries),
    ruleContext: {
      rules: spendingRules(company),
      entries,
      accounts,
      plans,
      payouts,
      bills: workspace.bills,
      currency,
    } satisfies RuleContext,
    runway: runway(entries, free.amount, today),
    proposals: detectRecurring(entries, workspace.bills, today),
    actions: weeklyActions({
      position,
      forecast,
      bills: active,
      entries,
      today,
      currency,
    }),
  };
}
export type CashView = ReturnType<typeof cashView>;

/** The forecast in one sentence: "€4.00 on 18 January, the day Cloudy is due". */
export function lowestPointReason({ forecast }: CashView, today: string) {
  if (!forecast) return "";
  const { lowest, cause } = forecast;
  if (lowest.date === today && !cause)
    return "Today. Nothing known takes it lower.";
  return `On ${longDate(lowest.date)}${cause ? `, the day ${cause.title} is due` : ""}`;
}

/** Explains a figure that is simply the sum of some records. */
export function sumOf(
  title: string,
  formula: string,
  entries: Entry[],
  lines: Explanation["lines"] = [],
): Explanation {
  return { title, basis: "fact", formula, lines, transactions: entries };
}
