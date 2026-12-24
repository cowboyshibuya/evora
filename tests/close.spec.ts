import { expect, test } from "@playwright/test";
import type { Entry, FinanceWorkspace } from "../src/lib/types";
import { accountantFiles } from "../src/lib/accountant";
import { briefMarkdown, cfoBrief } from "../src/lib/brief";
import { cashView } from "../src/lib/cash-view";
import {
  closeSnapshot,
  lockedChanges,
  monthClose,
  monthRange,
  monthToClose,
  type LockedRecord,
} from "../src/lib/close";
import { csv } from "../src/lib/csv";
import { irishTemplates } from "../src/lib/deadlines";
import { vatSummary } from "../src/lib/vat";
import { money } from "../src/lib/utils";

// Every supplier, customer and amount here is invented.
let id = 0;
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
const invoice = (direction: string, date: string, net: number, rate: number) =>
  tx("Work", date, net + Math.round((net * rate) / 100), {
    kind: "invoice",
    status: "sent",
    data: {
      client: "Harbour",
      number: "1",
      direction,
      issuedDate: date,
      taxRate: rate,
      lines: [{ description: "x", quantity: 1, unitPrice: net }],
    },
  });
const workspace = (
  extra: Partial<FinanceWorkspace> = {},
): FinanceWorkspace => ({
  company: {
    id: "c",
    logoKey: "",
    name: "Pebble Ltd",
    industry: "",
    currency: "EUR",
    country: "Ireland",
    email: "",
    address: "",
    taxId: "",
    fiscalMonth: 1,
    directorLoanOpening: null,
    directorLoanDate: null,
    taxReserve: null,
    taxReserveDate: null,
    spendingRules: null,
    role: "owner",
  },
  entries: [],
  accounts: [],
  checks: [],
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
const account = {
  id: "a",
  name: "Main",
  openingBalance: 10000,
  openingDate: "2026-01-01",
};
const check = (date: string, balance: number) => ({
  id: `k${++id}`,
  accountId: "a",
  date,
  balance,
  createdAt: date,
});

test("VAT covers both sides and counts each amount once", () => {
  const entries = [
    invoice("receivable", "2026-05-02", 10000, 23),
    invoice("payable", "2026-05-03", 5000, 21),
    { ...invoice("receivable", "2026-05-04", 9900, 23), status: "draft" },
    // The invoice above already carries this payment's VAT.
    tx("Payment", "2026-05-05", 12300, { data: { invoiceId: "x", vat: 2300 } }),
    tx("Desk", "2026-05-06", -12100, { data: { vat: 2100 } }),
    tx("Insurance", "2026-05-07", -4000, { data: { vat: 0 } }),
    tx("Hosting", "2026-05-08", -900),
    tx("Groceries", "2026-05-09", -500, {
      scope: "personal",
      data: { vat: 9 },
    }),
    tx("June", "2026-06-01", -1210, { data: { vat: 210 } }),
  ];
  const may = vatSummary(entries, "2026-05-01", "2026-05-31");
  expect(may).toMatchObject({
    onSales: 2300,
    onPurchases: 3150,
    difference: -850,
  });
  expect(may.purchases.map((l) => l.net)).toEqual([5000, 10000, 4000]);
  expect(may.unknown.map((e) => e.title)).toEqual(["Hosting"]);
  expect(vatSummary([])).toMatchObject({ onSales: 0, difference: 0 });
});

test("a month closes only on what the records show", () => {
  expect(monthRange("2028-02")).toEqual({
    from: "2028-02-01",
    to: "2028-02-29",
  });
  expect(monthToClose("2026-01-15")).toBe("2025-12");
  const receipt = tx("r.pdf", "2026-05-02", 0, { kind: "document" });
  const base = workspace({
    accounts: [account],
    entries: [
      receipt,
      tx("Desk", "2026-05-02", -3000, { data: { receiptId: receipt.id } }),
      tx("Lost file", "2026-05-03", -100, { data: { receiptId: "deleted" } }),
      tx("Toll", "2026-05-03", -200, { data: { noReceipt: true } }),
      tx("Mystery", "2026-05-04", -300, { scope: "unclear" }),
      tx("Dinner", "2026-05-05", -400, { scope: "personal" }),
      tx("After", "2026-06-02", -1000),
    ],
    checks: [check("2026-04-30", 1), check("2026-06-03", 5000)],
  });
  const close = (w: FinanceWorkspace) =>
    monthClose(w, "2026-05", cashView(w, "2026-06-10").ruleContext);
  const may = close(base),
    step = (name: string, c = may) => c.steps.find((s) => s.id === name)!;
  expect(may).toMatchObject({
    opening: 10000,
    closing: 6000,
    income: 0,
    expenses: 3300,
  });
  // €50 in June against €50 expected on that day.
  expect(step("balance").done).toBe(true);
  expect(step("classify").entries.map((e) => e.title)).toEqual(["Mystery"]);
  expect(step("receipts").entries.map((e) => e.title)).toEqual(["Lost file"]);
  expect(step("bills").done).toBe(true);
  expect(may.broken.map((b) => b.rule)).toEqual(["personal"]);
  const snapshot = closeSnapshot(may);
  expect(snapshot.open).toHaveLength(2);
  expect(snapshot.brokenRules).toHaveLength(1);

  const wrong = close({ ...base, checks: [check("2026-05-31", 3000)] });
  expect(step("balance", wrong)).toMatchObject({ done: false });
  expect(step("balance", wrong).notes[0]).toContain("€30.00 is unexplained");
  // A figure from before the month ended proves nothing about its end.
  expect(
    step("balance", close({ ...base, checks: [check("2026-05-30", 6000)] }))
      .done,
  ).toBe(false);
  expect(step("balance", close(workspace())).done).toBe(false);
  expect(close(workspace()).closing).toBeNull();
});

test("only changes that touch a locked month are logged", () => {
  const record = (
    name: string,
    date: string,
    amount: number,
  ): LockedRecord => ({ id: name, title: name, date, values: { amount } });
  const before = [
    record("same", "2026-05-01", 1),
    record("edited", "2026-05-02", 2),
    record("removed", "2026-05-03", 3),
    record("moved out", "2026-05-04", 4),
    record("open", "2026-06-01", 5),
  ];
  const after = [
    record("same", "2026-05-01", 1),
    record("edited", "2026-05-02", 20),
    record("moved out", "2026-06-04", 4),
    record("open", "2026-06-01", 50),
    record("added", "2026-05-09", 6),
  ];
  const changes = lockedChanges(before, after, ["2026-05"]);
  expect(changes.map((c) => [c.title, c.action, c.month])).toEqual([
    ["edited", "changed", "2026-05"],
    ["removed", "deleted", "2026-05"],
    ["moved out", "changed", "2026-05"],
    ["added", "added", "2026-05"],
  ]);
  expect(changes[0]).toMatchObject({
    before: { amount: 2 },
    after: { amount: 20 },
  });
  expect(lockedChanges(before, after, [])).toEqual([]);
});

test("the brief says what is unknown and never invents a zero", () => {
  const empty = cfoBrief(workspace(), "2026-06-10");
  expect(empty.cash.confirmed).toBeNull();
  expect(empty.freeToSpend.amount).toBeNull();
  expect(empty.forecast.lowest).toBeNull();
  expect(empty.recurringRevenue.monthly).toBeNull();
  expect(empty.openQuestions.length).toBeGreaterThan(3);
  const words = briefMarkdown(empty);
  expect(words).toContain("Cash in the bank (fact): Not enough data");
  expect(words).not.toMatch(/undefined|NaN|\[object|null/);

  const w = workspace({
    accounts: [account],
    checks: [check("2026-06-09", 7000)],
    entries: [
      tx("Tools | more", "2026-05-02", -1000, { category: "Office" }),
      tx("Tools", "2026-06-02", -1000, { category: "Office" }),
      tx("Dinner", "2026-06-03", -500, { scope: "personal" }),
    ],
    planned: [
      {
        id: "p",
        type: "refund",
        title: "Refund",
        amount: 900,
        date: "2026-06-20",
        certainty: "possible",
        project: "",
      },
    ],
    deadlines: [
      {
        id: "d",
        title: "Annual return",
        date: "2026-07-01",
        status: "to confirm",
        note: "",
        documentId: null,
      },
    ],
  });
  const brief = cfoBrief(w, "2026-06-10"),
    view = cashView(w, "2026-06-10");
  // The brief repeats the screens' figures exactly.
  expect(brief.cash.confirmed!.minor).toBe(view.position.confirmed);
  expect(brief.forecast.lowest!.minor).toBe(view.forecast!.lowest.balance);
  expect(brief.cash.accounts[0].unexplained!.minor).toBe(-500);
  expect(brief.spending.categories).toMatchObject([
    { name: "Office", thisMonth: { minor: 1000 }, lastMonth: { minor: 1000 } },
  ]);
  expect(brief.brokenRules).toHaveLength(1);
  const text = briefMarkdown(brief);
  for (const part of [
    "# CFO brief for Pebble Ltd, 10 June 2026",
    "Difference: -€5.00",
    "20 June 2026: Refund, €9.00",
    "Annual return (to confirm)",
  ])
    expect(text).toContain(part);
  expect(JSON.parse(JSON.stringify(brief))).toEqual(brief);
});

test("Irish deadlines are estimates that start as unconfirmed", () => {
  const dates = (today: string, fiscal = 1, returned = "") =>
    irishTemplates(today, fiscal, returned).map((t) => t.date);
  expect(dates("2026-12-24")).toEqual(["", "2027-09-23", "2027-01-23"]);
  expect(dates("2026-09-23")).toEqual(["", "2026-09-23", "2026-09-23"]);
  // A year that ends in March: the ninth month after is December.
  expect(dates("2026-06-01", 4)[1]).toBe("2026-12-23");
  // 56 days after 20 November falls in the next year.
  expect(dates("2027-01-05", 1, "2024-11-20")[0]).toBe("2027-01-15");
  for (const t of irishTemplates("2026-06-01", 1))
    expect(t.note).toContain("Confirm with your accountant");
});

test("the accountant pack balances and names its gaps", () => {
  const receipt = tx("desk/1.pdf", "2026-05-02", 0, { kind: "document" });
  const files = accountantFiles(
    workspace({
      company: {
        ...workspace().company!,
        directorLoanOpening: 1000,
        directorLoanDate: "2026-01-01",
      },
      accounts: [account],
      checks: [check("2026-05-31", 7000)],
      plans: [
        {
          id: "p",
          source: "manual",
          externalId: null,
          customer: "Willow",
          customerRef: "",
          currency: "EUR",
          startDate: "2026-05-01",
          endDate: null,
          late: false,
          prices: [{ from: "2026-05-01", amount: 12000, months: 12 }],
          terms: [],
        },
      ],
      entries: [
        receipt,
        tx("Earlier", "2026-04-01", -1000),
        tx("=Desk", "2026-05-02", -2420, {
          data: { receiptId: receipt.id, vat: 420 },
        }),
        tx("Dinner", "2026-05-03", -80, { scope: "personal" }),
        tx("Later", "2026-06-01", -9999),
      ],
    }),
    "2026-05-01",
    "2026-05-31",
  );
  const file = (name: string) => files.find((f) => f.name === name)!.content;
  expect(file("ledger.csv").split("\r\n")).toHaveLength(3);
  expect(file("ledger.csv")).toContain(`"'=Desk"`);
  expect(file("ledger.csv")).toContain(`"-24.20","4.20"`);
  expect(file("ledger.csv")).toContain("desk_1.pdf");
  // 100 − 10 before the period, −25 in it, and the bank €5 higher.
  expect(file("balances.csv")).toContain(
    `"Main","90.00","0.00","-25.00","0.00","65.00","70.00","2026-05-31","5.00"`,
  );
  expect(file("directors-loan.csv")).toContain(`"Dinner","-0.80","9.20"`);
  expect(file("prepaid-revenue.csv")).toContain(`"120.00","120.00"`);
  expect(file("vat.csv")).toContain(`"Purchases"`);
  expect(file("README.txt")).toContain("not been reviewed by an accountant");
});

test("spreadsheet text cannot run as a formula, and zero has no sign", () => {
  expect(csv(["a"], [{ a: "=1+1" }, { a: "-5.20" }, { a: "-cmd" }])).toBe(
    `\uFEFF"a"\r\n"'=1+1"\r\n"-5.20"\r\n"'-cmd"`,
  );
  expect(money(-0)).toBe("€0.00");
});
