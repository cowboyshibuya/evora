import { addDays, format, parseISO } from "date-fns";
import type { FinanceWorkspace } from "./types";
import { cashView, longDate, lowestPointReason } from "./cash-view";
import { categoryTotals } from "./finance";
import { monthRange, monthToClose } from "./close";
import { FORECAST_DAYS } from "./forecast";
import { MOVEMENTS } from "./revenue";
import { brokenRules, RULE_TEXT } from "./spending";
import { unclearSuppliers } from "./classification";
import { money } from "./utils";

const BILLS_DAYS = 30;

/**
 * The company's finances on one day, for a reader with no other context. Every
 * figure comes from the calculation the screens use.
 */
export function cfoBrief(workspace: FinanceWorkspace, today: string) {
  const view = cashView(workspace, today),
    { company, entries, plans, deadlines, stripe } = workspace,
    currency = company?.currency ?? "EUR",
    { position, free, forecast, runway, revenue, loan, ruleContext } = view;
  /** Null means unknown, never zero. */
  const amount = (minor: number | null) =>
    minor === null ? null : { minor, currency, text: money(minor, currency) };
  const month = today.slice(0, 7),
    previous = monthRange(monthToClose(today)),
    spent = categoryTotals(entries, `${month}-01`, today),
    before = categoryTotals(entries, previous.from, previous.to),
    until = format(addDays(parseISO(today), BILLS_DAYS), "yyyy-MM-dd"),
    unclear = unclearSuppliers(entries),
    known = plans.length > 0,
    movement = view.movement[0];
  const questions = [
    ...(position.confirmed === null ? [view.explain.cash.note!] : []),
    ...free.missing.map((part) => `How much is ${part}?`),
    ...(known
      ? []
      : ["Which customers pay regularly, how much and since when?"]),
    ...(loan.balance === null
      ? ["What was the director’s loan balance at the start of the records?"]
      : []),
    ...(unclear.length
      ? [
          `Are these business or personal: ${unclear
            .slice(0, 5)
            .map((g) => g.supplier)
            .join(", ")}${unclear.length > 5 ? ", and others" : ""}?`,
        ]
      : []),
    ...view.proposals.map(
      (p) =>
        `Is ${p.supplier} (${money(p.amount, currency)} ${p.frequency}) ${p.direction === "in" ? "income" : "a bill"} to expect again?`,
    ),
    ...(stripe?.skipped.length
      ? [`What do these customers pay a month: ${stripe.skipped.join(", ")}?`]
      : []),
    ...deadlines
      .filter((d) => d.status === "to confirm")
      .map((d) => `Is ${longDate(d.date)} right for “${d.title}”?`),
  ];
  return {
    title: `CFO brief for ${company?.name}`,
    date: today,
    company: {
      name: company?.name ?? "",
      country: company?.country ?? "",
      currency,
    },
    howToRead:
      "Amounts are whole minor units (cents) with their currency. Null means the figure is unknown, not zero. Facts come from the bank or from recorded transactions. Estimates depend on confirmed bills, plans and expected payments.",
    cash: {
      basis: "fact",
      confirmed: amount(position.confirmed),
      confirmedOn: position.confirmedOn,
      accounts: position.accounts.map((r) => ({
        name: r.account.name,
        bankShowed: amount(r.check?.balance ?? null),
        on: r.check?.date ?? null,
        transactionsAddUpTo: amount(r.expected),
        unexplained: amount(r.difference),
      })),
    },
    freeToSpend: {
      basis: "estimate",
      formula: view.explain.free.formula,
      amount: amount(free.amount),
      serviceStillOwed: known ? amount(free.prepaid.amount) : null,
      yearlyBills: amount(free.reserved),
      tax: amount(free.tax),
      notIncluded: free.missing,
    },
    forecast: {
      basis: "estimate",
      days: FORECAST_DAYS,
      lowest: forecast
        ? {
            ...amount(forecast.lowest.balance)!,
            date: forecast.lowest.date,
            reason: lowestPointReason(view, today),
          }
        : null,
      belowZeroOn: forecast?.runsOutOn ?? null,
      leftOutBecauseOnlyPossible: (forecast?.possible ?? []).map((i) => ({
        title: i.title,
        date: i.date,
        amount: amount(i.amount),
      })),
    },
    runway: {
      basis: "estimate",
      status: runway.status,
      months: runway.months,
      averageMonthlyBurn:
        runway.status === "unknown" ? null : amount(runway.monthlyBurn),
    },
    recurringRevenue: {
      basis: "estimate",
      monthly: known ? amount(revenue.amount) : null,
      customers: known ? revenue.customers : null,
      averagePrice: amount(revenue.average),
      largestCustomer: revenue.largest
        ? {
            name: revenue.largest.customer,
            share: `${revenue.largest.percent}%`,
          }
        : null,
      thisMonth: known
        ? {
            start: amount(movement.start),
            ...Object.fromEntries(
              MOVEMENTS.map((type) => [type, amount(movement[type])]),
            ),
            now: amount(movement.end),
          }
        : null,
    },
    spending: {
      basis: "fact",
      thisMonth: month,
      comparedWith: previous.from.slice(0, 7),
      note: "This month is not finished, so compare amounts with care.",
      categories: [...new Set([...spent, ...before].map((c) => c.name))].map(
        (name) => ({
          name,
          thisMonth: amount(spent.find((c) => c.name === name)?.amount ?? 0),
          lastMonth: amount(before.find((c) => c.name === name)?.amount ?? 0),
        }),
      ),
    },
    directorLoan: {
      basis: "fact",
      meaning:
        "Positive: the company owes the director. Negative: the reverse.",
      balance: amount(loan.balance),
    },
    upcomingBills: view.items
      .filter((i) => i.amount < 0 && i.date <= until)
      .map((i) => ({
        title: i.title,
        date: i.date,
        amount: amount(-i.amount),
        certainty: i.certainty,
      })),
    upcomingIncome: view.items
      .filter((i) => i.amount > 0 && i.date <= until)
      .map((i) => ({
        title: i.title,
        date: i.date,
        amount: amount(i.amount),
        certainty: i.certainty,
      })),
    brokenRules: brokenRules(ruleContext, previous.from, today).map((b) => ({
      rule: RULE_TEXT[b.rule](ruleContext.rules, currency),
      transaction: b.entry.title,
      date: b.entry.date,
      amount: amount(-b.entry.amount),
      reason: b.reason,
    })),
    deadlines: deadlines
      .filter((d) => d.status !== "filed")
      .map((d) => ({ title: d.title, date: d.date, status: d.status })),
    openQuestions: questions,
    limits:
      "Evora records and calculates. It does not confirm that the company is compliant and it does not replace an accountant.",
  };
}
export type CfoBrief = ReturnType<typeof cfoBrief>;

/** The same brief in words. */
export function briefMarkdown(b: CfoBrief) {
  type Amount = { text: string } | null;
  const show = (a: Amount) => a?.text ?? "Not enough data";
  const list = (lines: string[], empty: string) =>
    lines.length ? lines.map((l) => `- ${l}`) : [empty];
  const revenue = b.recurringRevenue,
    month = revenue.thisMonth as Record<string, Amount> | null;
  const cell = (text: string) => text.replaceAll("|", "\\|");
  return [
    `# ${b.title}, ${longDate(b.date)}`,
    "",
    `${b.company.country} company, amounts in ${b.company.currency}. ${b.howToRead}`,
    "",
    "## Cash",
    "",
    `- Cash in the bank (fact): ${show(b.cash.confirmed)}${b.cash.confirmedOn ? `, confirmed for ${longDate(b.cash.confirmedOn)}` : ""}`,
    `- Free to spend (estimate): ${show(b.freeToSpend.amount)}. ${b.freeToSpend.formula}`,
    `- Service still owed on prepaid plans (estimate): ${show(b.freeToSpend.serviceStillOwed)}`,
    `- Set aside for yearly bills (estimate): ${show(b.freeToSpend.yearlyBills)}`,
    `- Tax set aside: ${show(b.freeToSpend.tax)}`,
    ...(b.freeToSpend.notIncluded.length
      ? [`- Not included: ${b.freeToSpend.notIncluded.join(", and ")}`]
      : []),
    `- Lowest point in the next ${b.forecast.days} days (estimate): ${b.forecast.lowest ? `${b.forecast.lowest.text}. ${b.forecast.lowest.reason}` : "Not enough data"}`,
    ...(b.forecast.belowZeroOn
      ? [`- The account goes below zero on ${longDate(b.forecast.belowZeroOn)}`]
      : []),
    `- Runway (estimate): ${
      {
        unknown: "Not enough data",
        "not-burning": "The company is not burning cash",
        none: "There is no free cash left",
        months: `${b.runway.months} months at ${show(b.runway.averageMonthlyBurn)} a month`,
      }[b.runway.status]
    }`,
    `- Director’s loan: ${show(b.directorLoan.balance)}. ${b.directorLoan.meaning}`,
    "",
    "## Unexplained differences",
    "",
    ...list(
      b.cash.accounts
        .filter((a) => a.unexplained?.minor)
        .map(
          (a) =>
            `${a.name}: the bank showed ${show(a.bankShowed)} on ${longDate(a.on!)}, transactions add up to ${show(a.transactionsAddUpTo)}. Difference: ${show(a.unexplained)}`,
        ),
      b.cash.confirmed ? "None." : "Unknown until the balance is confirmed.",
    ),
    "",
    "## Recurring revenue",
    "",
    ...(month
      ? [
          `- Monthly recurring revenue (estimate): ${show(revenue.monthly)} from ${revenue.customers} paying customers`,
          `- This month: ${["start", ...MOVEMENTS, "now"].map((k) => `${k} ${show(month[k])}`).join(", ")}`,
          `- Average price a month: ${show(revenue.averagePrice)}`,
          ...(revenue.largestCustomer
            ? [
                `- Largest customer: ${revenue.largestCustomer.name}, ${revenue.largestCustomer.share} of recurring revenue`,
              ]
            : []),
        ]
      : ["Not enough data."]),
    "",
    "## Business costs by category",
    "",
    ...(b.spending.categories.length
      ? [
          `| Category | ${b.spending.thisMonth} so far | ${b.spending.comparedWith} |`,
          "| --- | ---: | ---: |",
          ...b.spending.categories.map(
            (c) =>
              `| ${cell(c.name)} | ${show(c.thisMonth)} | ${show(c.lastMonth)} |`,
          ),
        ]
      : ["No business costs are recorded for these months."]),
    "",
    `## Bills due in the next ${BILLS_DAYS} days`,
    "",
    ...list(
      b.upcomingBills.map(
        (i) =>
          `${longDate(i.date)}: ${i.title}, ${show(i.amount)} (${i.certainty})`,
      ),
      "None known.",
    ),
    "",
    `## Money expected in the next ${BILLS_DAYS} days`,
    "",
    ...list(
      b.upcomingIncome.map(
        (i) =>
          `${longDate(i.date)}: ${i.title}, ${show(i.amount)} (${i.certainty})`,
      ),
      "None known.",
    ),
    "",
    "## Money that may come but is not counted",
    "",
    ...list(
      b.forecast.leftOutBecauseOnlyPossible.map(
        (i) => `${longDate(i.date)}: ${i.title}, ${show(i.amount)}`,
      ),
      "None.",
    ),
    "",
    "## Broken spending rules, last month and this month",
    "",
    ...list(
      b.brokenRules.map(
        (r) =>
          `${r.rule}: ${r.transaction}, ${show(r.amount)} on ${longDate(r.date)}. ${r.reason}`,
      ),
      "None found in these records.",
    ),
    "",
    "## Deadlines",
    "",
    ...list(
      b.deadlines.map((d) => `${longDate(d.date)}: ${d.title} (${d.status})`),
      "None recorded.",
    ),
    "",
    "## Open questions",
    "",
    ...list(b.openQuestions, "None."),
    "",
    b.limits,
    "",
  ].join("\n");
}
