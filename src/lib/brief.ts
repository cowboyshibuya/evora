import { t } from "./i18n";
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
    ...free.missing.map((part) => t("How much is {part}?", { part: t(part) })),
    ...(known
      ? []
      : [t("Which customers pay regularly, how much and since when?")]),
    ...(loan.balance === null
      ? [t("What was the director’s loan balance at the start of the records?")]
      : []),
    ...(unclear.length
      ? [
          t("Are these business or personal: {value}{value2}?", {
            value: unclear
              .slice(0, 5)
              .map((g) => g.supplier)
              .join(", "),
            value2: unclear.length > 5 ? t(", and others") : "",
          }),
        ]
      : []),
    ...view.proposals.map((p) =>
      t(
        p.direction === "in"
          ? "Is {supplier} ({amount} {frequency}) income to expect again?"
          : "Is {supplier} ({amount} {frequency}) a bill to expect again?",
        {
          supplier: p.supplier,
          amount: money(p.amount, currency),
          frequency: t(p.frequency),
        },
      ),
    ),
    ...(stripe?.skipped.length
      ? [
          t("What do these customers pay a month: {value}?", {
            value: stripe.skipped.join(", "),
          }),
        ]
      : []),
    ...deadlines
      .filter((d) => d.status === "to confirm")
      .map((d) =>
        t("Is {date} right for “{title}”?", {
          date: longDate(d.date),
          title: t(d.title),
        }),
      ),
  ];
  return {
    title: t("CFO brief for {name}", { name: company?.name }),
    date: today,
    company: {
      name: company?.name ?? "",
      country: company?.country ?? "",
      currency,
    },
    howToRead: t(
      "Amounts are whole minor units (cents) with their currency. Null means the figure is unknown, not zero. Facts come from the bank or from recorded transactions. Estimates depend on confirmed bills, plans and expected payments.",
    ),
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
      note: t("This month is not finished, so compare amounts with care."),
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
      meaning: t(
        "Positive: the company owes the director. Negative: the reverse.",
      ),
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
      .map((d) => ({ title: t(d.title), date: d.date, status: d.status })),
    openQuestions: questions,
    limits: t(
      "Evora records and calculates. It does not confirm that the company is compliant and it does not replace an accountant.",
    ),
  };
}
export type CfoBrief = ReturnType<typeof cfoBrief>;

/** The same brief in words. */
export function briefMarkdown(b: CfoBrief) {
  type Amount = { text: string } | null;
  const show = (a: Amount) => a?.text ?? t("Not enough data");
  const list = (lines: string[], empty: string) =>
    lines.length ? lines.map((l) => `- ${l}`) : [empty];
  const revenue = b.recurringRevenue,
    month = revenue.thisMonth as Record<string, Amount> | null;
  const cell = (text: string) => text.replaceAll("|", "\\|");
  return [
    `# ${b.title}, ${longDate(b.date)}`,
    "",
    t("{country} company, amounts in {currency}. {howToRead}", {
      country: b.company.country,
      currency: b.company.currency,
      howToRead: b.howToRead,
    }),
    "",
    t("## Cash"),
    "",
    t("- Cash in the bank (fact): {value}{value2}", {
      value: show(b.cash.confirmed),
      value2: b.cash.confirmedOn
        ? t(", confirmed for {date}", { date: longDate(b.cash.confirmedOn) })
        : "",
    }),
    t("- Free to spend (estimate): {value}. {formula}", {
      value: show(b.freeToSpend.amount),
      formula: b.freeToSpend.formula,
    }),
    t("- Service still owed on prepaid plans (estimate): {value}", {
      value: show(b.freeToSpend.serviceStillOwed),
    }),
    t("- Set aside for yearly bills (estimate): {value}", {
      value: show(b.freeToSpend.yearlyBills),
    }),
    t("- Tax set aside: {value}", { value: show(b.freeToSpend.tax) }),
    ...(b.freeToSpend.notIncluded.length
      ? [
          t("- Not included: {value}", {
            value: b.freeToSpend.notIncluded.map((m) => t(m)).join(t(", and ")),
          }),
        ]
      : []),
    t("- Lowest point in the next {days} days (estimate): {value}", {
      days: b.forecast.days,
      value: b.forecast.lowest
        ? `${b.forecast.lowest.text}. ${b.forecast.lowest.reason}`
        : t("Not enough data"),
    }),
    ...(b.forecast.belowZeroOn
      ? [
          t("- The account goes below zero on {date}", {
            date: longDate(b.forecast.belowZeroOn),
          }),
        ]
      : []),
    t("- Runway (estimate): {value}", {
      value: {
        unknown: t("Not enough data"),
        "not-burning": t("The company is not burning cash"),
        none: t("There is no free cash left"),
        months: t("{months} months at {value} a month", {
          months: b.runway.months,
          value: show(b.runway.averageMonthlyBurn),
        }),
      }[b.runway.status],
    }),
    t("- Director’s loan: {value}. {meaning}", {
      value: show(b.directorLoan.balance),
      meaning: b.directorLoan.meaning,
    }),
    "",
    t("## Unexplained differences"),
    "",
    ...list(
      b.cash.accounts
        .filter((a) => a.unexplained?.minor)
        .map((a) =>
          t(
            "{name}: the bank showed {value} on {date}, transactions add up to {value2}. Difference: {value3}",
            {
              name: a.name,
              value: show(a.bankShowed),
              date: longDate(a.on!),
              value2: show(a.transactionsAddUpTo),
              value3: show(a.unexplained),
            },
          ),
        ),
      b.cash.confirmed
        ? t("None.")
        : t("Unknown until the balance is confirmed."),
    ),
    "",
    t("## Recurring revenue"),
    "",
    ...(month
      ? [
          t(
            "- Monthly recurring revenue (estimate): {value} from {customers} paying customers",
            { value: show(revenue.monthly), customers: revenue.customers },
          ),
          t("- This month: {value}", {
            value: ["start", ...MOVEMENTS, "now"]
              .map((k) => `${t(k)} ${show(month[k])}`)
              .join(", "),
          }),
          t("- Average price a month: {value}", {
            value: show(revenue.averagePrice),
          }),
          ...(revenue.largestCustomer
            ? [
                t("- Largest customer: {name}, {share} of recurring revenue", {
                  name: revenue.largestCustomer.name,
                  share: revenue.largestCustomer.share,
                }),
              ]
            : []),
        ]
      : [t("Not enough data.")]),
    "",
    t("## Business costs by category"),
    "",
    ...(b.spending.categories.length
      ? [
          t("| Category | {thisMonth} so far | {comparedWith} |", {
            thisMonth: b.spending.thisMonth,
            comparedWith: b.spending.comparedWith,
          }),
          "| --- | ---: | ---: |",
          ...b.spending.categories.map(
            (c) =>
              `| ${cell(c.name)} | ${show(c.thisMonth)} | ${show(c.lastMonth)} |`,
          ),
        ]
      : [t("No business costs are recorded for these months.")]),
    "",
    t("## Bills due in the next {days} days", { days: BILLS_DAYS }),
    "",
    ...list(
      b.upcomingBills.map(
        (i) =>
          `${longDate(i.date)}: ${i.title}, ${show(i.amount)} (${t(i.certainty)})`,
      ),
      t("None known."),
    ),
    "",
    t("## Money expected in the next {days} days", { days: BILLS_DAYS }),
    "",
    ...list(
      b.upcomingIncome.map(
        (i) =>
          `${longDate(i.date)}: ${i.title}, ${show(i.amount)} (${t(i.certainty)})`,
      ),
      t("None known."),
    ),
    "",
    t("## Money that may come but is not counted"),
    "",
    ...list(
      b.forecast.leftOutBecauseOnlyPossible.map(
        (i) => `${longDate(i.date)}: ${i.title}, ${show(i.amount)}`,
      ),
      "None.",
    ),
    "",
    t("## Broken spending rules, last month and this month"),
    "",
    ...list(
      b.brokenRules.map((r) =>
        t("{rule}: {transaction}, {value} on {date}. {reason}", {
          rule: r.rule,
          transaction: r.transaction,
          value: show(r.amount),
          date: longDate(r.date),
          reason: r.reason,
        }),
      ),
      t("None found in these records."),
    ),
    "",
    t("## Deadlines"),
    "",
    ...list(
      b.deadlines.map(
        (d) => `${longDate(d.date)}: ${d.title} (${t(d.status)})`,
      ),
      t("None recorded."),
    ),
    "",
    t("## Open questions"),
    "",
    ...list(b.openQuestions, t("None.")),
    "",
    b.limits,
    "",
  ].join("\n");
}
