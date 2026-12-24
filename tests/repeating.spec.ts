import { expect, test } from "@playwright/test";
import type {
  Entry,
  FinanceWorkspace,
  PlannedItem,
  RecurringBill,
} from "../src/lib/types";
import { cashView } from "../src/lib/cash-view";
import { yearlyReserve } from "../src/lib/cash";
import {
  billStatus,
  detectRecurring,
  nextOccurrence,
  occurrences,
  repeatFrom,
} from "../src/lib/recurring";
import { projectNames, projectTotals, upcomingView } from "../src/lib/upcoming";

// Every name and amount here is invented.
const today = "2026-06-10";
let id = 0;
const tx = (
  title: string,
  date: string,
  amount: number,
  data: Record<string, unknown> = {},
  extra: Partial<Entry> = {},
): Entry => ({
  id: `t${++id}`,
  companyId: "c",
  kind: "transaction",
  title,
  date,
  amount,
  category: "Other",
  status: "completed",
  data,
  accountId: "a",
  scope: "business",
  importKey: null,
  createdAt: "",
  updatedAt: "",
  ...extra,
});
const repeat = (extra: Partial<RecurringBill> = {}): RecurringBill => ({
  id: "r",
  match: "willow",
  supplier: "Willow",
  amount: 50000,
  frequency: "monthly",
  nextDate: "2026-06-20",
  anchorDay: 20,
  importance: "useful",
  scope: "business",
  foreignCurrency: "",
  status: "confirmed",
  direction: "in",
  endDate: null,
  project: "",
  ...extra,
});
const plan = (extra: Partial<PlannedItem> = {}): PlannedItem => ({
  id: "p",
  type: "other",
  title: "Camera",
  amount: -30000,
  date: "2026-07-01",
  certainty: "expected",
  project: "",
  ...extra,
});
const workspace = (
  extra: Partial<FinanceWorkspace> = {},
): FinanceWorkspace => ({
  company: null,
  entries: [],
  accounts: [
    { id: "a", name: "Main", openingBalance: 10000, openingDate: "2026-01-01" },
  ],
  checks: [
    {
      id: "k",
      accountId: "a",
      date: today,
      balance: 10000,
      createdAt: today,
    },
  ],
  rules: [],
  bills: [],
  planned: [],
  presets: [],
  plans: [],
  payouts: [],
  stripe: null,
  locks: [],
  changes: [],
  deadlines: [],
  tokens: [],
  ...extra,
});

test("a transaction repeats from its own date, without inventing past ones", () => {
  expect(repeatFrom("2026-06-10", "monthly", today).nextDate).toBe(
    "2026-07-10",
  );
  expect(repeatFrom("2026-06-10", "yearly", today).nextDate).toBe("2027-06-10");
  // Five months old: the next one ahead, not five missed payments.
  expect(repeatFrom("2026-01-15", "monthly", today).nextDate).toBe(
    "2026-06-15",
  );
  expect(repeatFrom("2026-01-31", "monthly", "2026-02-01")).toEqual({
    nextDate: "2026-02-28",
    anchorDay: 31,
  });
  expect(repeatFrom("2028-02-29", "yearly", "2028-03-01").nextDate).toBe(
    "2029-02-28",
  );
});

test("a last date ends the schedule and is itself included", () => {
  const r = repeat({ endDate: "2026-08-20" });
  expect(occurrences(r, "", "2027-01-01")).toEqual([
    "2026-06-20",
    "2026-07-20",
    "2026-08-20",
  ]);
  expect(nextOccurrence(r, "2026-08-21")).toBeNull();
  const yearly = repeat({
    direction: "out",
    frequency: "yearly",
    nextDate: "2026-09-01",
    anchorDay: 1,
  });
  expect(yearlyReserve(yearly, today)).toBeGreaterThan(0);
  expect(yearlyReserve({ ...yearly, endDate: "2026-08-01" }, today)).toBe(0);
  // Income is never something to save up for.
  expect(yearlyReserve({ ...yearly, direction: "in" }, today)).toBe(0);
  const ended = cashView(
    workspace({ bills: [repeat({ endDate: "2026-05-01" })] }),
    today,
  );
  expect(ended.income).toEqual([]);
  expect(ended.ended).toHaveLength(1);
});

test("repeating income raises the forecast, and late income does not", () => {
  const view = (w: Partial<FinanceWorkspace>) =>
    cashView(workspace({ bills: [repeat()], ...w }), today);
  const ahead = view({});
  expect(ahead.items.map((i) => [i.date, i.amount, i.certainty])).toEqual([
    ["2026-06-20", 50000, "expected"],
    ["2026-07-20", 50000, "expected"],
    ["2026-08-20", 50000, "expected"],
  ]);
  expect(ahead.forecast!.days.at(-1)!.balance).toBe(160000);
  expect(ahead.bills).toEqual([]);

  // Due on 20 April and 20 May, neither paid: only the latest stays visible.
  const late = view({ bills: [repeat({ nextDate: "2026-04-20" })] });
  expect(late.items[0]).toMatchObject({
    date: today,
    scheduled: "2026-05-20",
    certainty: "possible",
  });
  expect(late.items.filter((i) => i.certainty === "possible")).toHaveLength(1);
  expect(late.forecast!.days[0].balance).toBe(10000);
  // Later statement rows show it was missed, so the founder is told to ask.
  const missed = view({
    bills: [repeat({ nextDate: "2026-05-20" })],
    entries: [tx("Other", "2026-06-05", -1)],
  });
  expect(missed.actions.map((a) => a.title)).toContain(
    "Ask Willow for €500.00",
  );
});

test("a payment settles one date, by name or by link", () => {
  const status = (entries: Entry[], r = repeat()) =>
    billStatus(r, [r], entries, today, "2026-08-31").unpaid;
  expect(status([tx("Willow Ltd", "2026-06-22", 50000)])).toEqual([
    "2026-07-20",
    "2026-08-20",
  ]);
  // Money out to the same name is not the client paying.
  expect(status([tx("Willow", "2026-06-20", -50000)])).toHaveLength(3);
  // Recorded early under another name and another amount, for the July date.
  expect(
    status([
      tx("Bank ref 12", today, 90, { repeatId: "r", repeatDate: "2026-07-20" }),
    ]),
  ).toEqual(["2026-06-20", "2026-08-20"]);
  expect(
    status([tx("Willow", "2026-06-20", 50000, { repeatId: "deleted" })]),
  ).toHaveLength(2);
});

test("money is counted once: invoiced, recorded or only planned", () => {
  const invoice = tx(
    "Work",
    "2026-06-20",
    50000,
    {},
    {
      kind: "invoice",
      status: "sent",
      data: { client: "Willow", number: "7", direction: "receivable" },
    },
  );
  const total = (w: Partial<FinanceWorkspace>) =>
    upcomingView(workspace(w), today, 30).net;
  expect(total({ bills: [repeat()], entries: [invoice] })).toBe(50000);
  expect(total({ planned: [plan()] })).toBe(-30000);
  expect(
    total({
      planned: [plan()],
      entries: [tx("Camera", today, -29000, { plannedId: "p" })],
    }),
  ).toBe(0);
});

test("upcoming money is grouped by month and keeps possible apart", () => {
  const view = upcomingView(
    workspace({
      bills: [repeat()],
      planned: [
        plan(),
        plan({ id: "q", type: "refund", amount: 700, certainty: "possible" }),
      ],
    }),
    today,
    365,
  );
  expect(view.months).toHaveLength(12);
  expect(view.months[1]).toMatchObject({
    month: "2026-07",
    in: 50000,
    out: 30000,
    net: 20000,
    end: { date: "2026-07-31", balance: 80000 },
  });
  expect(view.months[1].possible).toHaveLength(1);
  const unknown = upcomingView(
    workspace({ checks: [], bills: [repeat()] }),
    today,
    30,
  );
  // Without a confirmed balance there is no projected balance, not zero.
  expect(unknown.months[0].end).toBeNull();
  expect(upcomingView(workspace(), today, 30)).toMatchObject({
    months: [],
    net: 0,
  });
});

test("a project adds what happened to what is coming, once", () => {
  const invoice = tx(
    "Site",
    "2026-05-01",
    80000,
    {},
    {
      kind: "invoice",
      status: "paid",
      data: { client: "Quay", number: "1", project: "Website" },
    },
  );
  const hosting = repeat({
    id: "h",
    match: "hostly",
    supplier: "Hostly",
    direction: "out",
    amount: 1000,
    nextDate: "2026-05-20",
    endDate: "2026-07-20",
    project: "Website",
  });
  const w = workspace({
    bills: [hosting],
    planned: [
      plan({ project: "website " }),
      plan({
        id: "q",
        type: "refund",
        amount: 700,
        certainty: "possible",
        project: "Website",
      }),
    ],
    entries: [
      invoice,
      tx("Quay", "2026-05-02", 80000, { invoiceId: invoice.id }),
      tx("Hostly", "2026-05-20", -1000),
      tx("Fonts", "2026-05-21", -500, { project: "WEBSITE" }),
      tx("Unrelated", "2026-05-22", -9999),
    ],
  });
  expect(projectTotals(w, today)).toHaveLength(1);
  expect(projectTotals(w, today)[0]).toMatchObject({
    received: 80000,
    spent: 1500,
    toReceive: 0,
    toSpend: 32000,
    result: 46500,
  });
  expect(projectNames(w)).toHaveLength(1);
  expect(projectTotals(workspace(), today)).toEqual([]);
});

test("repeating income is proposed apart from bills", () => {
  const entries = ["2026-04-20", "2026-05-20"].flatMap((date) => [
    tx("Willow", date, 50000),
    tx("Willow", date, -2000),
    tx("Me", date, 10000, {}, { scope: "personal" }),
  ]);
  expect(
    detectRecurring(entries, [], today)
      .map((p) => `${p.supplier} ${p.direction} ${p.amount}`)
      .sort(),
  ).toEqual(["Willow in 50000", "Willow out 2000"]);
  expect(
    detectRecurring(entries, [repeat()], today).map((p) => p.direction),
  ).toEqual(["out"]);
});
