import { addDays, format, parseISO } from "date-fns";
import type { Entry, Workspace } from "./types";
import { cashPosition, directorLoan, freeToSpend, runway } from "./cash";
import { weeklyActions } from "./actions";
import { buildForecast, FORECAST_DAYS, forecastItems } from "./forecast";
import { billStatus, detectRecurring } from "./recurring";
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
export function cashView(workspace: Workspace, today: string) {
  const { accounts, checks, entries, company } = workspace;
  const position = cashPosition(accounts, entries, checks, today),
    free = freeToSpend(position.confirmed, workspace.bills, today),
    items = forecastItems({
      entries,
      bills: workspace.bills,
      planned: workspace.planned,
      confirmedOn: position.confirmedOn,
      today,
    }),
    forecast =
      position.current === null
        ? null
        : buildForecast(position.current, items, today),
    end = format(addDays(parseISO(today), FORECAST_DAYS), "yyyy-MM-dd"),
    bills = workspace.bills
      .filter((b) => b.status === "confirmed")
      .map((b) => billStatus(b, workspace.bills, entries, today, end))
      .sort((a, b) => a.nextDue.localeCompare(b.nextDue)),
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
      formula: "Confirmed cash − money set aside for yearly bills.",
      lines:
        position.confirmed === null
          ? []
          : [
              { label: "Confirmed cash", amount: position.confirmed },
              ...free.reserves.map((r) => ({
                label: `Set aside for ${r.bill.supplier}`,
                amount: -r.amount,
                note: "One twelfth of the yearly bill for each month started",
              })),
            ],
      note:
        position.confirmed === null
          ? missingBalance
          : "Not included yet: tax you owe, and service still owed on annual plans. The real figure may be lower.",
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
    loan,
    explain,
    runway: runway(entries, free.amount, today),
    proposals: detectRecurring(entries, workspace.bills, today),
    actions: weeklyActions({
      position,
      forecast,
      bills,
      entries,
      today,
      currency: company?.currency,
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
