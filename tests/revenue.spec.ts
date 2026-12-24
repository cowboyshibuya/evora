import { expect, test } from "@playwright/test";
import type { Entry, Payout, Plan, RecurringBill } from "../src/lib/types";
import {
  matchPayouts,
  monthlyAmount,
  movementByMonth,
  prepaidRevenue,
  recurringRevenue,
  revenueHeld,
  revenueMovement,
} from "../src/lib/revenue";
import { freeToSpend } from "../src/lib/cash";
import { buildForecast, forecastItems } from "../src/lib/forecast";
import {
  brokenRules,
  canAfford,
  DEFAULT_RULES,
  reserveMonths,
  rulesBroken,
  type RuleContext,
} from "../src/lib/spending";
import {
  payoutBreakdown,
  plansFromStripe,
  type StripeInvoice,
  type StripeSubscription,
} from "../src/lib/stripe";
import { planInput, stripeKeyInput } from "../src/lib/validation";

// Every customer and amount here is invented.
let id = 0;
const plan = (
  customer: string,
  startDate: string,
  amount: number,
  months = 1,
  extra: Partial<Plan> = {},
): Plan => ({
  id: `p${++id}`,
  source: "manual",
  externalId: null,
  customer,
  customerRef: "",
  currency: "EUR",
  startDate,
  endDate: null,
  late: false,
  prices: [{ from: startDate, amount, months }],
  terms: [],
  ...extra,
});
const tx = (
  title: string,
  date: string,
  amount: number,
  extra: Partial<Entry> = {},
): Entry => ({
  id: `t${++id}`,
  companyId: "c",
  kind: "transaction",
  title,
  date,
  amount,
  category: "Software",
  status: "completed",
  data: {},
  accountId: "a",
  scope: "business",
  importKey: null,
  createdAt: "",
  updatedAt: "",
  ...extra,
});
const payout = (
  amount: number,
  arrivalDate: string,
  status = "paid",
): Payout => ({
  id: `o${++id}`,
  externalId: `po_${id}`,
  amount,
  currency: "EUR",
  arrivalDate,
  status,
  gross: null,
  fees: null,
  refunds: null,
  other: null,
});

test("recurring revenue adds monthly plans and a twelfth of yearly ones", () => {
  const plans = [
    plan("A", "2026-01-01", 2000),
    plan("B", "2026-01-01", 5000),
    plan("C", "2026-01-01", 20000, 12),
    plan("D", "2026-01-01", 20000, 12),
    plan("D", "2026-01-01", 20000, 12),
    plan("Gone", "2026-01-01", 9900, 1, { endDate: "2026-03-01" }),
    plan("Later", "2026-07-01", 9900),
    plan("Dollars", "2026-01-01", 9900, 1, { currency: "USD" }),
  ];
  const now = recurringRevenue(plans, "EUR", "2026-06-15");
  // €20 + €50 + 3 × €16.666…: rounded once, not three times.
  expect(now).toMatchObject({ amount: 12000, customers: 4, average: 3000 });
  expect(now.largest).toEqual({ customer: "B", amount: 5000, percent: 42 });
  expect(now.otherCurrency).toHaveLength(1);
  expect(monthlyAmount(plans[2], "2026-06-15")).toBe(1667);
  // The plan's last day is not included.
  expect(recurringRevenue(plans, "EUR", "2026-02-28").amount).toBe(21900);
  expect(recurringRevenue(plans, "EUR", "2026-03-01").amount).toBe(12000);
  expect(recurringRevenue([], "EUR", "2026-06-15")).toMatchObject({
    amount: 0,
    average: null,
    largest: null,
  });
});

test("movement names what changed and always adds up", () => {
  const plans = [
    plan("New", "2026-05-10", 2000),
    plan("Up", "2026-01-01", 2000, 1, {
      prices: [
        { from: "2026-01-01", amount: 2000, months: 1 },
        { from: "2026-05-03", amount: 5000, months: 1 },
      ],
    }),
    // Moved from €20 a month to €200 a year: a downgrade, not lost and new.
    plan("Down", "2026-01-01", 2000, 1, { endDate: "2026-05-15" }),
    plan("Down", "2026-05-15", 20000, 12),
    plan("Lost", "2026-01-01", 5000, 1, { endDate: "2026-05-20" }),
    plan("Tiny", "2026-05-01", 1000, 12),
  ];
  const may = revenueMovement(plans, "EUR", "2026-05-01", "2026-05-31");
  expect(may).toMatchObject({ start: 9000, upgraded: 3000, lost: -5000 });
  expect(may.downgraded).toBe(-333);
  expect(may.changes.map((c) => c.type).sort()).toEqual([
    "downgraded",
    "lost",
    "new",
    "new",
    "upgraded",
  ]);
  expect(may.start + may.new + may.upgraded + may.downgraded + may.lost).toBe(
    may.end,
  );
  expect(may.end).toBe(recurringRevenue(plans, "EUR", "2026-05-31").amount);
  const months = movementByMonth(plans, "EUR", "2026-06-10", 3);
  expect(months.map((m) => m.month)).toEqual(["2026-06", "2026-05", "2026-04"]);
  expect(months[0].start).toBe(months[1].end);
});

test("a yearly payment is earned one twelfth a month", () => {
  const yearly = plan("Y", "2026-01-31", 20000, 12);
  const owed = (date: string) => prepaidRevenue([yearly], "EUR", date).amount;
  expect(owed("2026-01-30")).toBe(0);
  expect(owed("2026-01-31")).toBe(20000);
  expect(owed("2026-07-31")).toBe(10000);
  expect(owed("2027-01-30")).toBe(1667);
  // Renewed: a plan typed in is assumed paid again.
  expect(owed("2027-01-31")).toBe(20000);
  // From Stripe only paid invoices count, so an unpaid renewal owes nothing.
  const stripe = {
    ...yearly,
    source: "stripe" as const,
    terms: [{ from: "2026-01-31", to: "2027-01-31", amount: 18000 }],
  };
  expect(prepaidRevenue([stripe], "EUR", "2026-07-31").amount).toBe(9000);
  expect(prepaidRevenue([stripe], "EUR", "2027-01-31").amount).toBe(0);
  // Monthly plans are never owed ahead.
  const monthly = plan("M", "2026-01-01", 2000);
  expect(prepaidRevenue([monthly], "EUR", "2026-01-15").amount).toBe(0);
  // Moving from monthly to yearly starts a new year on the change date.
  const moved = plan("V", "2026-01-01", 2000, 1, {
    prices: [
      { from: "2026-01-01", amount: 2000, months: 1 },
      { from: "2026-04-10", amount: 24000, months: 12 },
    ],
  });
  expect(prepaidRevenue([moved], "EUR", "2026-07-10").amount).toBe(18000);
});

test("free to spend subtracts every protected part and may be negative", () => {
  const plans = [plan("Y", "2026-06-01", 20000, 12)];
  const free = freeToSpend(10000, [], "2026-06-15", plans, "EUR", 5000);
  expect(free).toMatchObject({ amount: -15000, protected: 25000, missing: [] });
  // Zero tax is an answer. Unknown tax is not.
  expect(freeToSpend(0, [], "2026-06-15", plans, "EUR", 0).missing).toEqual([]);
  expect(freeToSpend(100, [], "2026-06-15")).toMatchObject({
    amount: 100,
    missing: ["service still owed on yearly plans", "tax you owe"],
  });
  expect(freeToSpend(null, [], "2026-06-15", plans).amount).toBeNull();
});

test("each payout pairs with one bank transaction", () => {
  const bank = [
    tx("Client", "2026-05-04", 7000),
    tx("Money added from STRIPE", "2026-05-05", 7000),
    tx("Money added from STRIPE", "2026-05-12", 7000),
    tx("Refund out", "2026-05-05", -7000),
  ];
  const payouts = [
    payout(7000, "2026-05-11"),
    payout(7000, "2026-05-04"),
    payout(7000, "2026-05-06", "failed"),
    payout(9900, "2026-05-04"),
  ];
  const matches = matchPayouts(payouts, bank);
  expect(matches.get(payouts[1].id)).toBe(bank[1]);
  expect(matches.get(payouts[0].id)).toBe(bank[2]);
  expect(matches.size).toBe(2);
});

test("a payout on its way is expected once, even if it was also planned", () => {
  const items = forecastItems({
    entries: [],
    bills: [],
    planned: [
      {
        id: "x",
        type: "payout",
        title: "Payout",
        amount: 1900,
        date: "2026-06-04",
        certainty: "expected",
        project: "",
      },
    ],
    payouts: [
      payout(1900, "2026-06-03", "in_transit"),
      payout(5000, "2026-06-01"),
    ],
    confirmedOn: "2026-06-01",
    today: "2026-06-01",
  });
  expect(items.map((i) => [i.source, i.amount, i.certainty])).toEqual([
    ["payout", 1900, "expected"],
  ]);
});

const context = (extra: Partial<RuleContext> = {}): RuleContext => ({
  rules: DEFAULT_RULES,
  entries: [],
  accounts: [
    { id: "a", name: "Main", openingBalance: 30000, openingDate: "2026-01-01" },
  ],
  plans: [],
  payouts: [],
  bills: [],
  currency: "EUR",
  ...extra,
});
const afford = (
  amount: number,
  {
    balance = 10000,
    free = balance,
    items = [] as [string, number][],
    kind = "other" as const,
    repeats = "once" as "once" | "monthly" | "yearly",
    ctx = context(),
  }: {
    balance?: number;
    free?: number;
    items?: [string, number][];
    kind?: "other" | "optional" | "training" | "salary";
    repeats?: "once" | "monthly" | "yearly";
    ctx?: RuleContext;
  } = {},
) =>
  canAfford(
    { amount, repeats, kind },
    {
      free,
      confirmed: balance,
      forecast: buildForecast(
        balance,
        items.map(([date, value], i) => ({
          id: `${i}`,
          sourceId: "",
          source: "planned" as const,
          title: "x",
          amount: value,
          date,
          certainty: "expected" as const,
        })),
        "2026-06-01",
      ),
      today: "2026-06-01",
      context: ctx,
    },
  );

test("“Can I afford this?” answers yes, wait or no with the figures", () => {
  expect(afford(10000)).toMatchObject({
    answer: "yes",
    free: { before: 10000, after: 0 },
    lowest: { after: { balance: 0 } },
  });
  expect(afford(10001).answer).toBe("no");
  // A later bill makes today's money already spoken for.
  expect(afford(5000, { items: [["2026-06-10", -6000]] })).toMatchObject({
    answer: "no",
    lowest: {
      before: { balance: 4000 },
      after: { date: "2026-06-10", balance: -1000 },
    },
  });
  // Money expected on the 12th makes it affordable from that day.
  expect(
    afford(5000, { balance: 1000, items: [["2026-06-12", 6000]] }),
  ).toMatchObject({ answer: "wait", until: "2026-06-12" });
  // Protected cash is not free, even when the balance would hold.
  expect(afford(5000, { free: 2000 }).answer).toBe("no");
  // €40 a month is paid three times in the window.
  expect(afford(4000, { repeats: "monthly" })).toMatchObject({
    answer: "no",
    lowest: { after: { balance: -2000 } },
  });
  expect(afford(100, { balance: 50 })).toMatchObject({
    answer: "no",
    free: { after: -50 },
  });
});

test("an optional purchase waits for the days after a payout", () => {
  const ctx = context({ entries: [tx("From STRIPE", "2026-05-30", 7000)] });
  expect(afford(100, { kind: "optional", ctx })).toMatchObject({
    answer: "wait",
    until: "2026-06-06",
    broken: [{ rule: "payout" }],
  });
  expect(afford(100, { kind: "other", ctx }).answer).toBe("yes");
  const off = {
    ...ctx,
    rules: { ...DEFAULT_RULES, payout: { on: false, days: 7 } },
  };
  expect(afford(100, { kind: "optional", ctx: off }).answer).toBe("yes");
});

test("reserve and salary rules need evidence before they warn", () => {
  const costs = ["2026-03-05", "2026-04-05", "2026-05-05"].map((d) =>
    tx("Costs", d, -6000),
  );
  const ctx = context({ entries: costs });
  // €120 left, €60 a month.
  expect(reserveMonths(ctx, "2026-06-01")).toBe(2);
  expect(rulesBroken("training", "2026-06-01", ctx)).toHaveLength(1);
  expect(reserveMonths(context(), "2026-06-01")).toBeNull();
  expect(rulesBroken("training", "2026-06-01", context())).toEqual([]);

  const steady = [plan("Big", "2026-02-10", 100000)];
  expect(revenueHeld([], "EUR", 100000, 3, "2026-06-01")).toBeNull();
  expect(revenueHeld(steady, "EUR", 100000, 3, "2026-06-01")).toBe(true);
  expect(revenueHeld(steady, "EUR", 100000, 3, "2026-04-01")).toBe(false);
  expect(
    rulesBroken("salary", "2026-04-01", context({ plans: steady })),
  ).toHaveLength(1);
});

test("the monthly review lists each broken rule with its transaction", () => {
  const bill: RecurringBill = {
    id: "b",
    match: "musicbox",
    supplier: "Musicbox",
    amount: 1200,
    frequency: "monthly",
    nextDate: "2026-06-02",
    anchorDay: 2,
    importance: "optional",
    scope: "business",
    foreignCurrency: "",
    status: "confirmed",
    direction: "out",
    endDate: null,
    project: "",
  };
  const entries = [
    tx("Payout from STRIPE", "2026-06-01", 9000),
    tx("Musicbox", "2026-06-02", -1200),
    tx("Hosting", "2026-06-02", -900),
    tx("Chair", "2026-06-03", -5000, { data: { optional: true } }),
    tx("Dinner", "2026-06-04", -3000, { scope: "personal" }),
    tx("Money in", "2026-06-04", 3000, { scope: "personal" }),
    tx("Mystery", "2026-06-05", -100, { scope: "unclear" }),
    tx("Dinner", "2026-07-04", -3000, { scope: "personal" }),
  ];
  expect(
    brokenRules(
      context({ entries, bills: [bill] }),
      "2026-06-01",
      "2026-06-30",
    ).map((b) => [b.rule, b.entry.title]),
  ).toEqual([
    ["payout", "Musicbox"],
    ["payout", "Chair"],
    ["personal", "Dinner"],
  ]);
});

const at = (date: string) => Date.parse(date) / 1000;
const subscription = (
  extra: Partial<StripeSubscription> = {},
  price: Partial<StripeSubscription["items"]["data"][number]["price"]> = {},
): StripeSubscription => ({
  id: "sub_1",
  status: "active",
  currency: "eur",
  customer: { id: "cus_1", name: "Pebble" },
  start_date: at("2026-01-10"),
  trial_end: null,
  ended_at: null,
  current_period_start: at("2026-05-10"),
  items: {
    data: [
      {
        quantity: 2,
        price: {
          unit_amount: 12100,
          recurring: { interval: "year", interval_count: 1 },
          ...price,
        },
      },
    ],
  },
  ...extra,
});
const invoice = (extra: Partial<StripeInvoice> = {}): StripeInvoice => ({
  id: "in_1",
  subscription: "sub_1",
  created: at("2026-01-10"),
  total: 24200,
  total_excluding_tax: 20000,
  lines: {
    data: [
      {
        type: "subscription",
        proration: false,
        amount: 24200,
        period: { start: at("2026-01-10"), end: at("2027-01-10") },
      },
    ],
  },
  ...extra,
});
const read = (
  subscriptions: StripeSubscription[],
  invoices: StripeInvoice[] = [],
  refunds: Parameters<typeof plansFromStripe>[2] = [],
  known: Plan[] = [],
) => plansFromStripe(subscriptions, invoices, refunds, known, "2026-06-01");

test("Stripe subscriptions become plans before tax, after discounts", () => {
  const inclusive = read(
    [subscription({}, { tax_behavior: "inclusive" })],
    [invoice()],
  ).plans[0];
  expect(inclusive).toMatchObject({
    customer: "Pebble",
    startDate: "2026-01-10",
    prices: [{ amount: 20000, months: 12 }],
    terms: [{ from: "2026-01-10", to: "2027-01-10", amount: 20000 }],
  });
  const coupon = (duration: string) =>
    read([
      subscription({
        discount: { coupon: { percent_off: 12.5, amount_off: null, duration } },
      }),
    ]).plans[0].prices[0].amount;
  expect(coupon("forever")).toBe(21175);
  expect(coupon("once")).toBe(24200);
  // Half refunded: half the service is still owed.
  expect(
    read(
      [subscription()],
      [invoice()],
      [
        { amount: 12100, status: "succeeded", charge: { invoice: "in_1" } },
        { amount: 9000, status: "failed", charge: { invoice: "in_1" } },
      ],
    ).plans[0].terms[0].amount,
  ).toBe(10000);
});

test("Stripe states that are not revenue are left out or named", () => {
  const result = read([
    subscription({ status: "incomplete_expired" }),
    subscription({ id: "metered" }, { unit_amount: null }),
    subscription({ id: "free" }, { unit_amount: 0 }),
    subscription({ id: "trial", trial_end: at("2026-07-01") }),
    subscription({ id: "late", status: "past_due" }),
    subscription({ id: "unpaid", status: "unpaid" }),
    subscription({
      id: "gone",
      status: "canceled",
      ended_at: at("2026-04-01"),
    }),
  ]);
  expect(result.skipped).toEqual(["Pebble"]);
  expect(
    result.plans.map((p) => [p.externalId, p.startDate, p.endDate, p.late]),
  ).toEqual([
    ["trial", "2026-07-01", null, false],
    ["late", "2026-01-10", null, true],
    ["unpaid", "2026-01-10", "2026-05-10", false],
    ["gone", "2026-01-10", "2026-04-01", false],
  ]);
});

test("a Stripe price change is dated when it is first seen", () => {
  const [first] = read([subscription()]).plans;
  const known = [{ ...first, id: "k", source: "stripe" as const }];
  const same = read([subscription()], [], [], known).plans[0];
  expect(same.prices).toEqual(first.prices);
  const changed = read(
    [subscription({}, { unit_amount: 15000 })],
    [],
    [],
    known,
  ).plans[0];
  expect(changed.prices.map((p) => [p.from, p.amount])).toEqual([
    ["2026-01-10", 24200],
    ["2026-06-01", 30000],
  ]);
});

test("a payout is payments minus refunds and fees, plus the rest", () => {
  const parts = payoutBreakdown([
    { type: "charge", amount: 10000, fee: 200 },
    { type: "refund", amount: -2000, fee: 0 },
    { type: "stripe_fee", amount: -100, fee: 0 },
    { type: "payout", amount: -7700, fee: 0 },
  ]);
  expect(parts).toEqual({
    gross: 10000,
    fees: 200,
    refunds: 2000,
    other: -100,
  });
  expect(parts.gross - parts.refunds - parts.fees + parts.other).toBe(7700);
});

test("only a restricted Stripe key and ordered prices are accepted", () => {
  expect(stripeKeyInput.safeParse({ key: "rk_test_abc123" }).success).toBe(
    true,
  );
  for (const key of ["sk_live_abc", "pk_live_abc", "rk_live_", ""])
    expect(stripeKeyInput.safeParse({ key }).success, key).toBe(false);
  const base = { customer: "A", startDate: "2026-01-01", endDate: null };
  const price = (from: string, months = 1) => ({ from, amount: 100, months });
  const valid = (prices: unknown[]) =>
    planInput.safeParse({ ...base, prices }).success;
  expect(valid([price("2026-01-01"), price("2026-02-01")])).toBe(true);
  expect(valid([price("2026-02-01")])).toBe(false);
  expect(valid([price("2026-01-01"), price("2026-01-01")])).toBe(false);
  expect(valid([price("2026-01-01", 5)])).toBe(false);
});
