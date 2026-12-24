import type { Payout, Plan, PlanPrice, PlanTerm } from "./types";
import { PLAN_MONTHS } from "./revenue";

/** The parts of Stripe's objects Evora reads, for API version 2024-06-20. */
export const STRIPE_VERSION = "2024-06-20";
export interface StripeSubscription {
  id: string;
  status: string;
  currency: string;
  customer:
    string | { id: string; name?: string | null; email?: string | null };
  start_date: number;
  trial_end: number | null;
  ended_at: number | null;
  current_period_start: number;
  discount?: {
    coupon: {
      percent_off: number | null;
      amount_off: number | null;
      duration: string;
    };
  } | null;
  items: {
    data: {
      quantity?: number;
      price: {
        unit_amount: number | null;
        tax_behavior?: string | null;
        recurring: { interval: string; interval_count: number } | null;
      };
    }[];
  };
}
export interface StripeInvoice {
  id: string;
  subscription: string | null;
  created: number;
  total: number;
  total_excluding_tax: number | null;
  lines: {
    data: {
      type: string;
      proration: boolean;
      amount: number;
      period: { start: number; end: number };
    }[];
  };
}
export interface StripePayout {
  id: string;
  amount: number;
  currency: string;
  arrival_date: number;
  status: string;
}
export interface StripeRefund {
  amount: number;
  status: string | null;
  charge: string | { invoice: string | null } | null;
}
export interface StripeBalanceTransaction {
  type: string;
  amount: number;
  fee: number;
}

const day = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 10);

/** Invoice amount before tax, after discounts, less anything refunded. */
function termsOf(
  subscriptionId: string,
  invoices: StripeInvoice[],
  refunds: StripeRefund[],
): PlanTerm[] {
  return invoices
    .filter((i) => i.subscription === subscriptionId && i.total > 0)
    .flatMap((invoice) => {
      const lines = invoice.lines.data.filter(
        (l) => l.type === "subscription" && !l.proration && l.amount > 0,
      );
      const line = lines[0];
      // Under 45 days is a monthly plan: nothing is owed far ahead.
      if (!line || line.period.end - line.period.start < 45 * 86400) return [];
      const refunded = refunds
        .filter(
          (r) =>
            r.status !== "failed" &&
            r.status !== "canceled" &&
            r.charge &&
            typeof r.charge === "object" &&
            r.charge.invoice === invoice.id,
        )
        .reduce((s, r) => s + r.amount, 0);
      const net = invoice.total_excluding_tax ?? invoice.total,
        amount = Math.round((net * (invoice.total - refunded)) / invoice.total);
      return amount > 0
        ? [{ from: day(line.period.start), to: day(line.period.end), amount }]
        : [];
    })
    .sort((a, b) => a.from.localeCompare(b.from));
}

export type SyncedPlan = Omit<Plan, "id" | "source">;

/** Turns subscriptions into plans, and says which ones could not be counted. */
export function plansFromStripe(
  subscriptions: StripeSubscription[],
  invoices: StripeInvoice[],
  refunds: StripeRefund[],
  known: Plan[],
  today: string,
) {
  const plans: SyncedPlan[] = [],
    skipped: string[] = [];
  for (const s of subscriptions) {
    // Never started paying.
    if (["incomplete", "incomplete_expired"].includes(s.status)) continue;
    const customer = typeof s.customer === "string" ? null : s.customer,
      name = customer?.name || customer?.email || "Unnamed customer",
      recurring = s.items.data[0]?.price.recurring,
      months =
        recurring?.interval === "month"
          ? recurring.interval_count
          : recurring?.interval === "year"
            ? recurring.interval_count * 12
            : 0;
    if (
      !PLAN_MONTHS.includes(months) ||
      s.items.data.some((i) => i.price.unit_amount === null)
    ) {
      skipped.push(name);
      continue;
    }
    let amount = s.items.data.reduce(
      (sum, i) => sum + i.price.unit_amount! * (i.quantity ?? 1),
      0,
    );
    const coupon = s.discount?.coupon;
    if (coupon && coupon.duration !== "once") {
      if (coupon.percent_off)
        amount -= Math.round(
          (amount * Math.round(coupon.percent_off * 100)) / 10000,
        );
      if (coupon.amount_off) amount -= coupon.amount_off;
    }
    // Prices that include tax are reduced by the share on the last invoice.
    if (s.items.data.some((i) => i.price.tax_behavior === "inclusive")) {
      const last = invoices
        .filter((i) => i.subscription === s.id && i.total > 0)
        .sort((a, b) => b.created - a.created)[0];
      if (last?.total_excluding_tax != null)
        amount = Math.round((amount * last.total_excluding_tax) / last.total);
    }
    // Free plans bring in no revenue.
    if (amount <= 0) continue;
    const startDate = day(
        Math.max(s.start_date, s.trial_end ?? 0) || s.start_date,
      ),
      price: PlanPrice = { from: startDate, amount, months },
      before = known.find((p) => p.externalId === s.id)?.prices,
      last = before?.at(-1);
    plans.push({
      externalId: s.id,
      customer: name.slice(0, 240),
      customerRef: typeof s.customer === "string" ? s.customer : s.customer.id,
      currency: s.currency.toUpperCase(),
      startDate,
      endDate: s.ended_at
        ? day(s.ended_at)
        : ["unpaid", "canceled", "paused"].includes(s.status)
          ? day(s.current_period_start)
          : null,
      late: s.status === "past_due",
      // Stripe only tells today's price, so a change is dated when it is seen.
      prices:
        !before || !last
          ? [price]
          : last.amount === amount && last.months === months
            ? before
            : [
                ...before.filter((p) => p.from < today),
                { from: today, amount, months },
              ],
      terms: termsOf(s.id, invoices, refunds),
    });
  }
  return { plans, skipped };
}

export function payoutFromStripe(p: StripePayout): Omit<Payout, "id"> {
  return {
    externalId: p.id,
    amount: p.amount,
    currency: p.currency.toUpperCase(),
    arrivalDate: day(p.arrival_date),
    status: p.status,
    gross: null,
    fees: null,
    refunds: null,
    other: null,
  };
}

/** What one payout is made of: gross − refunds − fees + other = payout. */
export function payoutBreakdown(transactions: StripeBalanceTransaction[]) {
  const total = { gross: 0, fees: 0, refunds: 0, other: 0 };
  for (const t of transactions) {
    if (t.type === "payout") continue;
    total.fees += t.fee;
    if (t.type === "charge" || t.type === "payment") total.gross += t.amount;
    else if (t.type === "refund" || t.type === "payment_refund")
      total.refunds -= t.amount;
    else total.other += t.amount;
  }
  return total;
}
