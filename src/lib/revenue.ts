import {
  addDays,
  addMonths,
  differenceInMonths,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from "date-fns";
import type { Entry, Payout, Plan, PlanTerm } from "./types";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
const shift = (date: string, days: number) =>
  iso(addDays(parseISO(date), days));

/**
 * Billing periods whose monthly share is exact in 72nds, so totals stay whole
 * numbers until one final rounding.
 */
export const PLAN_MONTHS = [1, 2, 3, 4, 6, 12, 24, 36];
const PARTS = 72;

export const isActive = (plan: Plan, date: string) =>
  plan.startDate <= date && (!plan.endDate || date < plan.endDate);

export function priceOn(plan: Plan, date: string) {
  return plan.prices.filter((p) => p.from <= date).at(-1) ?? plan.prices[0];
}
const parts = (plan: Plan, date: string) => {
  const price = priceOn(plan, date);
  return isActive(plan, date) ? (price.amount * PARTS) / price.months : 0;
};
const rounded = (value: number) => Math.round(value / PARTS);
const customerKey = (plan: Plan) =>
  plan.customerRef || plan.customer.trim().toLowerCase();

/** One plan's share of a month, before tax and payment fees. */
export const monthlyAmount = (plan: Plan, date: string) =>
  rounded(parts(plan, date));

/** MRR = active monthly plans + longer plans divided by their months. */
export function recurringRevenue(
  plans: Plan[],
  currency: string,
  date: string,
) {
  const active = plans.filter((p) => isActive(p, date)),
    counted = active.filter((p) => p.currency === currency),
    customers = new Map<string, { customer: string; parts: number }>();
  for (const plan of counted) {
    const key = customerKey(plan),
      known = customers.get(key);
    customers.set(key, {
      customer: plan.customer,
      parts: (known?.parts || 0) + parts(plan, date),
    });
  }
  const total = [...customers.values()].reduce((s, c) => s + c.parts, 0),
    largest = [...customers.values()].sort((a, b) => b.parts - a.parts)[0];
  return {
    amount: rounded(total),
    plans: counted,
    otherCurrency: active.filter((p) => p.currency !== currency),
    late: counted.filter((p) => p.late),
    customers: customers.size,
    average: customers.size ? Math.round(total / PARTS / customers.size) : null,
    largest: largest
      ? {
          customer: largest.customer,
          amount: rounded(largest.parts),
          percent: Math.round((largest.parts * 100) / total),
        }
      : null,
  };
}

export const MOVEMENTS = ["new", "upgraded", "downgraded", "lost"] as const;
export type Movement = (typeof MOVEMENTS)[number];

/**
 * What changed between the day before `from` and `to`, by customer: someone who
 * swaps one plan for another is an upgrade or downgrade, not lost and new.
 */
export function revenueMovement(
  plans: Plan[],
  currency: string,
  from: string,
  to: string,
) {
  const before = shift(from, -1),
    customers = new Map<string, { customer: string; a: number; b: number }>();
  for (const plan of plans.filter((p) => p.currency === currency)) {
    const key = customerKey(plan),
      known = customers.get(key) || { customer: plan.customer, a: 0, b: 0 };
    known.a += parts(plan, before);
    known.b += parts(plan, to);
    customers.set(key, known);
  }
  const changes = [...customers.values()]
    .filter((c) => c.a !== c.b)
    .map(({ customer, a, b }) => ({
      customer,
      type: (!a
        ? "new"
        : !b
          ? "lost"
          : b > a
            ? "upgraded"
            : "downgraded") as Movement,
      change: b - a,
    }));
  // Rounding the running total keeps start + movements = end to the cent.
  let running = [...customers.values()].reduce((s, c) => s + c.a, 0);
  const start = rounded(running);
  const totals = Object.fromEntries(
    MOVEMENTS.map((type) => {
      const previous = rounded(running);
      running += changes
        .filter((c) => c.type === type)
        .reduce((s, c) => s + c.change, 0);
      return [type, rounded(running) - previous];
    }),
  ) as Record<Movement, number>;
  return {
    start,
    ...totals,
    end: rounded(running),
    changes: changes.map((c) => ({ ...c, change: rounded(c.change) })),
  };
}

/** Movement for each of the last months, newest first. */
export function movementByMonth(
  plans: Plan[],
  currency: string,
  today: string,
  months = 6,
) {
  return Array.from({ length: months }, (_, i) => {
    const from = iso(addMonths(startOfMonth(parseISO(today)), -i)),
      end = iso(endOfMonth(parseISO(from)));
    return {
      month: from.slice(0, 7),
      ...revenueMovement(plans, currency, from, end < today ? end : today),
    };
  });
}

/** True, false, or null when plans do not reach back far enough to know. */
export function revenueHeld(
  plans: Plan[],
  currency: string,
  amount: number,
  months: number,
  date: string,
) {
  if (!plans.length) return null;
  return Array.from({ length: months }, (_, i) =>
    iso(addDays(addMonths(startOfMonth(parseISO(date)), -i), -1)),
  ).every((end) => recurringRevenue(plans, currency, end).amount >= amount);
}

/**
 * Paid periods. Stripe's come from paid invoices. A plan typed in has none, so
 * the current period is assumed paid on its renewal date.
 */
function paidTerms(plan: Plan, date: string): PlanTerm[] {
  if (plan.source === "stripe" || date < plan.startDate) return plan.terms;
  const past = plan.prices.filter((p) => p.from <= date),
    { months } = past.at(-1) ?? plan.prices[0];
  // A new price keeps the renewal date; a new billing period restarts it.
  const change = past.reduce(
      (found, p, i) => (p.months !== months ? i : found),
      -1,
    ),
    start = parseISO(past[change + 1]?.from ?? plan.startDate),
    index = Math.floor(differenceInMonths(parseISO(date), start) / months),
    from = iso(addMonths(start, index * months));
  return [
    {
      from,
      to: iso(addMonths(start, (index + 1) * months)),
      amount: priceOn(plan, from).amount,
    },
  ];
}

/**
 * Service still owed on plans paid ahead: a yearly payment is earned one twelfth
 * as each month ends. Monthly plans are never paid far enough ahead to count.
 */
export function prepaidRevenue(plans: Plan[], currency: string, date: string) {
  const owed = plans
    .filter((p) => p.currency === currency && (!p.endDate || date < p.endDate))
    .flatMap((plan) =>
      paidTerms(plan, date)
        .filter((t) => t.from <= date && date < t.to)
        .map((term) => {
          const total = differenceInMonths(
              parseISO(term.to),
              parseISO(term.from),
            ),
            earned = differenceInMonths(parseISO(date), parseISO(term.from));
          return {
            plan,
            term,
            monthsLeft: total - earned,
            amount:
              total > 1
                ? term.amount - Math.round((term.amount * earned) / total)
                : 0,
          };
        }),
    )
    .filter((o) => o.amount > 0);
  return { amount: owed.reduce((s, o) => s + o.amount, 0), owed };
}

const DAY = 86_400_000;
/**
 * Pairs each payout with the bank transaction that received it. Revenue is
 * always the bank transaction; the payout only explains it, so nothing is
 * counted twice.
 */
export function matchPayouts(payouts: Payout[], entries: Entry[]) {
  const used = new Set<string>(),
    matches = new Map<string, Entry>();
  const incoming = entries.filter(
    (e) => e.kind === "transaction" && e.amount > 0,
  );
  const paid = payouts
    .filter((p) => p.status === "paid")
    .sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
  for (const payout of paid) {
    const apart = (e: Entry) =>
      (Date.parse(e.date) - Date.parse(payout.arrivalDate)) / DAY;
    const match = incoming
      .filter(
        (e) =>
          e.amount === payout.amount &&
          !used.has(e.id) &&
          apart(e) >= -3 &&
          apart(e) <= 7,
      )
      .sort(
        (a, b) =>
          Number(/stripe/i.test(b.title)) - Number(/stripe/i.test(a.title)) ||
          Math.abs(apart(a)) - Math.abs(apart(b)),
      )[0];
    if (!match) continue;
    used.add(match.id);
    matches.set(payout.id, match);
  }
  return matches;
}
