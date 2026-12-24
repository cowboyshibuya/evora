import { t } from "./i18n";
import { addDays, addMonths, format, parseISO, startOfMonth } from "date-fns";
import type {
  BankAccount,
  Company,
  Entry,
  Frequency,
  Payout,
  Plan,
  RecurringBill,
} from "./types";
import { expectedBalance } from "./cash";
import { billCharges, occurrences } from "./recurring";
import { matchPayouts, revenueHeld } from "./revenue";
import type { Forecast } from "./forecast";
import { money, shortDate } from "./utils";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
const shift = (date: string, days: number) =>
  iso(addDays(parseISO(date), days));

export interface SpendingRules {
  payout: { on: boolean; days: number };
  training: { on: boolean; months: number };
  salary: { on: boolean; amount: number; months: number };
  personal: { on: boolean };
}
export type RuleKind = keyof SpendingRules;
export const DEFAULT_RULES: SpendingRules = {
  payout: { on: true, days: 7 },
  training: { on: true, months: 3 },
  salary: { on: true, amount: 100000, months: 3 },
  personal: { on: true },
};
export const spendingRules = (company: Company | null) =>
  company?.spendingRules ?? DEFAULT_RULES;

export const RULE_TEXT: Record<
  RuleKind,
  (rules: SpendingRules, currency: string) => string
> = {
  payout: (r) =>
    t("No optional purchase for {days} days after a payout", {
      days: r.payout.days,
    }),
  training: (r) =>
    t("No training purchase until cash covers {months} months of costs", {
      months: r.training.months,
    }),
  salary: (r, currency) =>
    t(
      "No salary until monthly recurring revenue has stayed at {amount} for {months} months",
      { amount: money(r.salary.amount, currency), months: r.salary.months },
    ),
  personal: () => t("No personal spending on the company account"),
};

export type PurchaseKind = "optional" | "training" | "salary" | "other";
export interface RuleContext {
  rules: SpendingRules;
  entries: Entry[];
  accounts: BankAccount[];
  plans: Plan[];
  payouts: Payout[];
  bills: RecurringBill[];
  currency: string;
}

/** Dates on which a payout reached the bank, from Stripe or the bank's words. */
function payoutDates({ entries, payouts }: RuleContext) {
  const matched = [...matchPayouts(payouts, entries).values()];
  return [
    ...matched,
    ...entries.filter(
      (e) =>
        e.kind === "transaction" &&
        e.amount > 0 &&
        /stripe|payout/i.test(e.title),
    ),
  ].map((e) => e.date);
}

/** Months of business costs the bank balance covered on a day. */
export function reserveMonths(
  { entries, accounts }: Pick<RuleContext, "entries" | "accounts">,
  date: string,
) {
  const open = accounts.filter((a) => a.openingDate <= date),
    from = iso(addMonths(startOfMonth(parseISO(date)), -3)),
    to = iso(startOfMonth(parseISO(date)));
  const costs = entries.filter(
    (e) =>
      e.kind === "transaction" &&
      e.scope === "business" &&
      e.amount < 0 &&
      e.date >= from &&
      e.date < to,
  );
  if (!open.length || !costs.length) return null;
  const spent = -costs.reduce((s, e) => s + e.amount, 0),
    balance = open.reduce((s, a) => s + expectedBalance(a, entries, date), 0);
  return balance <= 0 ? 0 : Math.floor((balance * 30) / spent) / 10;
}

export interface RuleBreak {
  rule: RuleKind;
  reason: string;
  /** When the rule would stop applying, if that is a date. */
  until?: string;
}

/** Rules a purchase of this kind breaks on a day. They warn and never block. */
export function rulesBroken(
  kind: PurchaseKind,
  date: string,
  context: RuleContext,
): RuleBreak[] {
  const { rules, plans, currency } = context,
    broken: RuleBreak[] = [];
  if (kind === "optional" && rules.payout.on) {
    const last = payoutDates(context)
      .filter((d) => d <= date && shift(d, rules.payout.days) > date)
      .sort()
      .at(-1);
    if (last)
      broken.push({
        rule: "payout",
        reason: t("A payout arrived on {date}, less than {days} days before.", {
          date: shortDate(last),
          days: rules.payout.days,
        }),
        until: shift(last, rules.payout.days),
      });
  }
  if (kind === "training" && rules.training.on) {
    const months = reserveMonths(context, date);
    if (months !== null && months < rules.training.months)
      broken.push({
        rule: "training",
        reason: t("Cash covered {months} months of costs, not {months2}.", {
          months,
          months2: rules.training.months,
        }),
      });
  }
  if (
    kind === "salary" &&
    rules.salary.on &&
    revenueHeld(
      plans,
      currency,
      rules.salary.amount,
      rules.salary.months,
      date,
    ) === false
  )
    broken.push({
      rule: "salary",
      reason: t(
        "Monthly recurring revenue had not stayed at {amount} for {months} months.",
        {
          amount: money(rules.salary.amount, currency),
          months: rules.salary.months,
        },
      ),
    });
  return broken;
}

/** Every transaction in a period that broke a rule, for the monthly review. */
export function brokenRules(context: RuleContext, from: string, to: string) {
  const { entries, bills, rules } = context,
    optional = new Set(
      bills
        .filter((b) => b.importance === "optional" && b.status === "confirmed")
        .flatMap((b) => billCharges(b, bills, entries))
        .map((e) => e.id),
    );
  return entries
    .filter(
      (e) =>
        e.kind === "transaction" &&
        e.amount < 0 &&
        e.date >= from &&
        e.date <= to,
    )
    .flatMap((entry): (RuleBreak & { entry: Entry })[] => {
      if (entry.scope === "personal")
        return rules.personal.on
          ? [
              {
                entry,
                rule: "personal",
                reason: t("This is personal spending on a company account."),
              },
            ]
          : [];
      if (entry.scope !== "business") return [];
      const kinds: PurchaseKind[] = [
        ...(entry.data.optional === true || optional.has(entry.id)
          ? (["optional"] as const)
          : []),
        ...(entry.category === "Training" ? (["training"] as const) : []),
        ...(entry.category === "Payroll" ? (["salary"] as const) : []),
      ];
      return kinds
        .flatMap((kind) => rulesBroken(kind, entry.date, context))
        .map((b) => ({ ...b, entry }));
    })
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date));
}

export interface Purchase {
  amount: number;
  repeats: "once" | Extract<Frequency, "monthly" | "yearly">;
  kind: PurchaseKind;
}
export interface Affordability {
  answer: "yes" | "wait" | "no";
  /** The day to wait for. */
  until?: string;
  reason: string;
  free: { before: number; after: number };
  lowest: {
    before: { date: string; balance: number };
    after: { date: string; balance: number };
  };
  broken: RuleBreak[];
}

/**
 * Affordable on a day when free cash covers the first payment and the balance
 * never goes below zero afterwards. The first such day in the forecast wins.
 */
export function canAfford(
  purchase: Purchase,
  {
    free,
    confirmed,
    forecast,
    today,
    context,
  }: {
    free: number;
    confirmed: number;
    forecast: Forecast;
    today: string;
    context: RuleContext;
  },
): Affordability {
  const { days } = forecast,
    end = days.at(-1)!.date;
  const payments = (start: string) =>
    purchase.repeats === "once"
      ? [start]
      : occurrences(
          {
            frequency: purchase.repeats,
            nextDate: start,
            anchorDay: Number(start.slice(8)),
          },
          start,
          end,
        );
  // Starting later must not look cheaper because payments leave the window.
  const left = days.at(-1)!.balance - purchase.amount * payments(today).length;
  const after = (start: string) => {
    const dates = payments(start);
    return days
      .filter((d) => d.date >= start)
      .map((d) => ({
        date: d.date,
        balance:
          d.balance -
          purchase.amount * dates.filter((date) => date <= d.date).length,
      }))
      .reduce((low, d) => (d.balance < low.balance ? d : low));
  };
  const enough = (day: { date: string; balance: number }) =>
    free + day.balance - confirmed >= purchase.amount &&
    after(day.date).balance >= 0 &&
    left >= 0;
  const now = after(today),
    broken = rulesBroken(purchase.kind, today, context),
    ruleUntil =
      broken
        .map((b) => b.until || "")
        .sort()
        .at(-1) || "",
    // A rule without a date cannot be waited out within the forecast.
    open = broken.find((b) => !b.until),
    first = days.find((d) => d.date >= ruleUntil && enough(d)),
    figures = {
      free: { before: free, after: free - purchase.amount },
      lowest: { before: forecast.lowest, after: now },
      broken,
    },
    currency = context.currency;
  if (enough(days[0]) && !broken.length)
    return {
      ...figures,
      answer: "yes",
      reason: t(
        "You keep {amount} free, and the balance stays above zero for {count} days.",
        { amount: money(figures.free.after, currency), count: days.length - 1 },
      ),
    };
  const shortfall =
    figures.free.after < 0
      ? t("It would take {amount} from money that is already spoken for.", {
          amount: money(-figures.free.after, currency),
        })
      : now.balance < 0
        ? t("The account would reach {amount} on {date}.", {
            amount: money(now.balance, currency),
            date: shortDate(now.date),
          })
        : broken[0]?.reason || t("Bills due today leave too little for it.");
  if (first && !open)
    return { ...figures, answer: "wait", until: first.date, reason: shortfall };
  return {
    ...figures,
    answer: "no",
    reason:
      figures.free.after < 0 || now.balance < 0
        ? t(
            "{shortfall} No day in the next {count} days changes that, from what is known now.",
            { shortfall, count: days.length - 1 },
          )
        : (open?.reason ?? shortfall),
  };
}
