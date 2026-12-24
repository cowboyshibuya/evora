import { test, expect } from "@playwright/test";
import type {
  BalanceCheck,
  BankAccount,
  Entry,
  PlannedItem,
  RecurringBill,
} from "../src/lib/types";
import { detectDecimal, minorToInput, parseMinor } from "../src/lib/money";
import {
  cashPosition,
  cashStatement,
  directorLoan,
  expectedBalance,
  freeToSpend,
  likelyCauses,
  reconcile,
  runway,
  yearlyReserve,
} from "../src/lib/cash";
import {
  findRule,
  supplierKey,
  unclearSuppliers,
} from "../src/lib/classification";
import {
  billStatus,
  detectRecurring,
  monthlyCost,
  nextOccurrence,
  occurrences,
} from "../src/lib/recurring";
import { buildForecast, forecastItems } from "../src/lib/forecast";
import { categoryTotals, monthlySeries, summarize } from "../src/lib/finance";
import { weeklyActions } from "../src/lib/actions";
import {
  detectDateFormat,
  EMPTY_SETTINGS,
  importedTransaction,
  parseDate,
  planImport,
  presetFor,
  readRows,
  REVOLUT_BUSINESS,
  suggestMapping,
  type ImportSettings,
} from "../src/lib/import";

// Every supplier, customer and amount here is invented.
let id = 0;
const tx = (
  title: string,
  date: string,
  amount: number,
  extra: Partial<Entry> = {},
): Entry => ({
  id: `t${++id}`,
  companyId: "c1",
  kind: "transaction",
  title,
  date,
  amount,
  category: "Software",
  status: "completed",
  data: {},
  accountId: "a1",
  scope: "business",
  importKey: null,
  createdAt: "",
  updatedAt: "",
  ...extra,
});
const invoice = (
  client: string,
  date: string,
  amount: number,
  direction = "receivable",
  data = {},
) =>
  tx(client, date, amount, {
    kind: "invoice",
    status: "sent",
    data: { client, number: "INV-1", direction, ...data },
  });
const account: BankAccount = {
  id: "a1",
  name: "Main",
  openingBalance: 10000,
  openingDate: "2026-01-01",
};
const check = (
  date: string,
  balance: number,
  createdAt = date,
): BalanceCheck => ({
  id: `k${++id}`,
  accountId: "a1",
  date,
  balance,
  createdAt,
});
const bill = (extra: Partial<RecurringBill> = {}): RecurringBill => ({
  direction: "out",
  endDate: null,
  project: "",
  id: `b${++id}`,
  match: "hostly",
  supplier: "Hostly",
  amount: 2000,
  frequency: "monthly",
  nextDate: "2026-06-10",
  anchorDay: 10,
  importance: "essential",
  scope: "business",
  foreignCurrency: "",
  status: "confirmed",
  ...extra,
});

test("amounts parse exactly, and ambiguous ones are refused", () => {
  expect(parseMinor("1,234.56", "EUR")).toBe(123456);
  expect(parseMinor("1,234", "EUR")).toBe(123400);
  expect(parseMinor("1.234,5", "EUR", ",")).toBe(123450);
  expect(parseMinor("-€0.07", "EUR")).toBe(-7);
  expect(parseMinor("(12.00)", "EUR")).toBe(-1200);
  expect(parseMinor("−4.35", "EUR")).toBe(-435);
  expect(parseMinor("1.10", "EUR")).toBe(110);
  expect(parseMinor("840.00 THB", "THB")).toBe(84000);
  expect(parseMinor("500", "JPY")).toBe(500);
  expect(parseMinor("0.00", "EUR")).toBe(0);
  for (const bad of ["$20.00", "20 USD", "1.005", "12,34", "", "abc", "1.2.3"])
    expect(() => parseMinor(bad, "EUR"), bad).toThrow();
  expect(detectDecimal(["12.50", "1,234"])).toBe(".");
  expect(detectDecimal(["12,50"])).toBe(",");
  expect(detectDecimal(["1.234,50"])).toBe(",");
  expect(detectDecimal(["1,234"])).toBeNull();
  expect(detectDecimal(["10", "20"])).toBe(".");
  expect(minorToInput(-5)).toBe("-0.05");
  expect(minorToInput(1234)).toBe("12.34");
});

test("expected balance is opening plus transactions, and €30 stays unexplained", () => {
  const entries = [
    tx("Client", "2026-02-01", 250000),
    tx("Supplier", "2026-02-02", -255000),
    tx("Before opening", "2025-12-31", 99900),
    tx("Other account", "2026-02-03", 5000, { accountId: "a2" }),
  ];
  expect(expectedBalance(account, entries)).toBe(5000);
  const result = reconcile(
    account,
    entries,
    [check("2026-02-10", 2000)],
    "2026-02-10",
  );
  expect(result.difference).toBe(-3000);
  const causes = likelyCauses(result, entries).join(" ");
  expect(causes).toContain("missing import");
  expect(causes).toContain("pending payment");
  // A second figure for the same day wins; the first one is kept.
  expect(
    reconcile(
      account,
      entries,
      [
        check("2026-02-10", 2000, "2026-02-10T09:00"),
        check("2026-02-10", 5000, "2026-02-10T10:00"),
      ],
      "2026-02-10",
    ).difference,
  ).toBe(0);
});

test("likely causes point to transactions without an account and repeated amounts", () => {
  const entries = [
    tx("Rent", "2026-02-01", -3000, { accountId: null }),
    tx("Twice", "2026-02-02", 3000),
  ];
  const result = reconcile(
    account,
    entries,
    [check("2026-02-10", 10000)],
    "2026-02-10",
  );
  expect(result.difference).toBe(-3000);
  const causes = likelyCauses(result, entries);
  expect(causes[0]).toContain("exactly this amount");
  expect(causes[1]).toContain("Twice");
});

test("cash is unknown until every account is confirmed, and can be under €1 or negative", () => {
  const second = { ...account, id: "a2", name: "Savings" };
  expect(cashPosition([], [], [], "2026-02-10").confirmed).toBeNull();
  expect(
    cashPosition(
      [account, second],
      [],
      [check("2026-02-01", 500)],
      "2026-02-10",
    ),
  ).toMatchObject({ confirmed: null, current: null, unconfirmed: [second] });
  expect(
    cashPosition(
      [account],
      [tx("Later", "2026-02-05", -90)],
      [check("2026-02-01", 40)],
      "2026-02-10",
    ),
  ).toMatchObject({ confirmed: 40, current: -50, confirmedOn: "2026-02-01" });
  // Zero is a real balance, not missing data.
  expect(
    cashPosition([account], [], [check("2026-02-01", 0)], "2026-02-10")
      .confirmed,
  ).toBe(0);
});

test("yearly bills are set aside month by month and free cash can be negative", () => {
  const yearly = bill({
    frequency: "yearly",
    amount: 12000,
    nextDate: "2026-12-15",
    anchorDay: 15,
  });
  expect(yearlyReserve(yearly, "2026-12-15")).toBe(12000);
  expect(yearlyReserve(yearly, "2026-11-15")).toBe(11000);
  expect(yearlyReserve(yearly, "2026-06-15")).toBe(6000);
  expect(yearlyReserve(yearly, "2025-12-16")).toBe(0);
  expect(yearlyReserve(bill(), "2026-06-01")).toBe(0);
  expect(freeToSpend(5000, [yearly], "2026-06-15").amount).toBe(-1000);
  expect(freeToSpend(null, [yearly], "2026-06-15").amount).toBeNull();
  expect(freeToSpend(0, [], "2026-06-15").amount).toBe(0);
});

test("personal money moves the director's loan and never business figures", () => {
  const entries = [
    tx("Sale", "2026-03-01", 10000),
    tx("Hosting", "2026-03-02", -2000),
    tx("Groceries", "2026-03-03", -1500, { scope: "personal" }),
    tx("From the founder", "2026-03-04", 5000, { scope: "personal" }),
    tx("To savings", "2026-03-05", -700, { scope: "transfer" }),
    tx("Mystery", "2026-03-06", -300, { scope: "unclear" }),
  ];
  const summary = summarize(entries);
  expect(summary).toMatchObject({ income: 10000, expenses: 2000, net: 8000 });
  expect(summary.unclear.out).toBe(300);
  expect(categoryTotals(entries)).toEqual([{ name: "Software", amount: 2000 }]);
  expect(directorLoan(entries, null, null)).toMatchObject({
    balance: null,
    contributed: 5000,
    spent: 1500,
    movement: 3500,
  });
  expect(directorLoan(entries, -4000, "2026-01-01").balance).toBe(-500);
  expect(directorLoan(entries, 0, "2026-03-04").balance).toBe(5000);
  expect(directorLoan([], 0, "2026-01-01").balance).toBe(0);
});

test("the cash statement runs from an opening to a closing balance", () => {
  const entries = [
    tx("Earlier", "2026-01-20", -4000),
    tx("In", "2026-02-01", 250000),
    tx("Out", "2026-02-28", -255000),
    tx("Savings", "2026-02-28", -100, { scope: "transfer" }),
    tx("Later", "2026-03-01", 900),
  ];
  expect(
    cashStatement([account], entries, "2026-02-01", "2026-02-28"),
  ).toMatchObject({
    opening: 6000,
    in: 250000,
    out: -255000,
    transferred: -100,
    closing: 900,
  });
  expect(cashStatement([account], entries, "", "")).toMatchObject({
    opening: 10000,
    closing: 1800,
  });
  expect(cashStatement([], entries, "", "")).toBeNull();
  expect(
    cashStatement([account], entries, "2025-01-01", "2025-12-31"),
  ).toBeNull();
});

test("runway uses three complete months and says when there is no burn", () => {
  const months = ["2026-03-05", "2026-04-05", "2026-05-05"];
  const burning = months.map((d) => tx("Costs", d, -10000));
  expect(runway(burning, 25000, "2026-06-15")).toMatchObject({
    status: "months",
    monthlyBurn: 10000,
    months: 2.5,
  });
  expect(runway(burning, -1, "2026-06-15").status).toBe("none");
  expect(runway(burning, null, "2026-06-15").status).toBe("unknown");
  expect(runway([], 25000, "2026-06-15").status).toBe("unknown");
  expect(
    runway(
      [...burning, ...months.map((d) => tx("Sales", d, 10000))],
      25000,
      "2026-06-15",
    ).status,
  ).toBe("not-burning");
  // Money from the founder does not hide the burn.
  expect(
    runway(
      [...burning, tx("Founder", "2026-04-01", 90000, { scope: "personal" })],
      25000,
      "2026-06-15",
    ).monthlyBurn,
  ).toBe(10000);
});

test("supplier names match across bank spellings, and rules apply to them", () => {
  for (const name of [
    "Tunebox*p4a538c58f",
    "TUNEBOX P47d0d2051",
    "Tunebox.com",
    "Tunebox* Tunebox.c",
  ])
    expect(supplierKey(name), name).toBe("tunebox");
  expect(supplierKey("Cloudy*storage M97nmk")).toBe("cloudy storage");
  expect(supplierKey("Bank Fee • Plan")).not.toBe(
    supplierKey("Bank Fee • App"),
  );
  expect(supplierKey("12345")).toBe("12345");
  const rule = {
    id: "r",
    match: "tunebox",
    supplier: "Tunebox",
    scope: "personal" as const,
    category: "Other",
  };
  expect(findRule("Tunebox*zz9", [rule])).toBe(rule);
  expect(
    unclearSuppliers([
      tx("Tunebox*a1", "2026-01-01", -100, { scope: "unclear" }),
      tx("Tunebox*b2", "2026-02-01", -100, { scope: "unclear" }),
      tx("Big One", "2026-02-01", -900, { scope: "unclear" }),
      tx("Known", "2026-02-01", -5000),
    ]).map((g) => [g.key, g.entries.length]),
  ).toEqual([
    ["big one", 1],
    ["tunebox", 2],
  ]);
});

test("schedules keep month ends and monthly cost divides yearly bills by 12", () => {
  const end = bill({ nextDate: "2027-01-31", anchorDay: 31 });
  expect(occurrences(end, "2027-01-01", "2027-04-30")).toEqual([
    "2027-01-31",
    "2027-02-28",
    "2027-03-31",
    "2027-04-30",
  ]);
  expect(nextOccurrence(end, "2027-02-01")).toBe("2027-02-28");
  expect(
    monthlyCost([
      { amount: 1000, frequency: "monthly" },
      { amount: 1200, frequency: "yearly" },
      { amount: 300, frequency: "quarterly" },
    ]),
  ).toBe(1200);
  expect(monthlyCost([])).toBe(0);
});

test("repeating charges are proposed once, following price changes and separate plans", () => {
  const charges = [
    tx("Datastore", "2026-01-18", -2180),
    tx("Datastore", "2026-03-01", -2971),
    tx("Datastore", "2026-04-18", -2995),
    tx("Datastore", "2026-05-18", -3108),
    tx("Datastore", "2026-06-18", -3581),
    tx("Fee • Plan", "2026-05-02", -1000),
    tx("Fee • Plan", "2026-06-02", -1000),
    tx("Taxi", "2026-06-01", -400),
    tx("Taxi", "2026-06-02", -400),
    tx("Stopped", "2026-01-10", -500),
    tx("Stopped", "2026-02-10", -500),
    tx("Domain", "2025-07-03", -1500),
    tx("Domain", "2026-07-03", -1500),
  ];
  const found = detectRecurring(charges, [], "2026-07-04");
  expect(
    found.map((p) => [p.supplier, p.frequency, p.amount, p.nextDate]).sort(),
  ).toEqual(
    [
      ["Datastore", "monthly", 3581, "2026-07-18"],
      ["Fee • Plan", "monthly", 1000, "2026-07-02"],
      ["Domain", "yearly", 1500, "2027-07-03"],
    ].sort(),
  );
  expect(found.find((p) => p.supplier === "Fee • Plan")!.isNew).toBe(true);
  expect(
    detectRecurring(
      charges,
      [bill({ match: "datastore", amount: 3581, status: "dismissed" })],
      "2026-07-04",
    ).some((p) => p.supplier === "Datastore"),
  ).toBe(false);
});

test("a price increase and a missed charge are flagged, exchange rates are not", () => {
  const b = bill();
  const status = (entries: Entry[], today = "2026-07-20", item = b) =>
    billStatus(item, [item], entries, today, "2026-09-01");
  const raised = status([
    tx("Hostly", "2026-06-10", -2000),
    tx("Hostly", "2026-07-11", -2050),
  ]);
  expect(raised.increase).toMatchObject({ from: 2000, to: 2050 });
  expect(raised.missed).toBeNull();
  expect(raised.unpaid).toEqual(["2026-08-10"]);
  const missed = status([
    tx("Hostly", "2026-06-10", -2000),
    tx("Something else", "2026-07-18", -100),
  ]);
  expect(missed.missed).toBe("2026-07-10");
  // Without newer transactions the charge may simply not be imported yet.
  expect(status([tx("Hostly", "2026-06-10", -2000)]).missed).toBeNull();
  const usd = (date: string, eur: number, amount: number) =>
    tx("Hostly", date, eur, {
      data: { original: { currency: "USD", amount } },
    });
  const foreign = bill({ foreignCurrency: "USD" });
  expect(
    status(
      [usd("2026-06-10", -2000, -2200), usd("2026-07-10", -2060, -2200)],
      "2026-07-20",
      foreign,
    ).increase,
  ).toBeNull();
  expect(
    status(
      [usd("2026-06-10", -2000, -2200), usd("2026-07-10", -2060, -2500)],
      "2026-07-20",
      foreign,
    ).increase,
  ).toMatchObject({ from: 2200, to: 2500, currency: "USD" });
});

test("the forecast finds its lowest point, date and cause; refunds stay possible", () => {
  const today = "2026-06-01";
  const planned: PlannedItem[] = [
    {
      id: "p1",
      type: "payout",
      title: "Card payout",
      amount: 5000,
      date: "2026-06-20",
      certainty: "expected",
      project: "",
    },
    {
      id: "p2",
      type: "refund",
      title: "Refund asked",
      amount: 9000,
      date: "2026-06-05",
      certainty: "certain",
      project: "",
    },
  ];
  const input = {
    entries: [
      invoice("Late client", "2026-05-01", 70000),
      invoice("Client", "2026-07-01", 8000),
      invoice("Printer", "2026-05-20", 500, "payable"),
    ],
    bills: [bill()],
    planned,
    confirmedOn: today,
    today,
  };
  const items = forecastItems(input);
  const forecast = buildForecast(2900, items, today);
  expect(forecast.days).toHaveLength(91);
  // 29.00 − 5.00 due now − 20.00 on 10 June = 4.00
  expect(forecast.lowest).toEqual({ date: "2026-06-10", balance: 400 });
  expect(forecast.cause?.title).toBe("Hostly");
  expect(forecast.runsOutOn).toBeNull();
  expect(forecast.possible.map((i) => i.title).sort()).toEqual([
    "Late client · INV-1",
    "Refund asked",
  ]);
  const without = buildForecast(
    2900,
    forecastItems({ ...input, planned: [planned[0]] }),
    today,
  );
  expect(without.days).toEqual(forecast.days);
  // Final balance: 2900 − 500 − 3 × 2000 + 5000 + 8000
  expect(forecast.days.at(-1)!.balance).toBe(9400);
  expect(buildForecast(100, items, today).runsOutOn).toBe(today);
  expect(buildForecast(0, [], today)).toMatchObject({
    lowest: { date: today, balance: 0 },
    runsOutOn: null,
  });
});

test("the forecast counts a bill once: not when paid, confirmed before, or invoiced", () => {
  const base = { planned: [], today: "2026-06-12", days: 30 };
  const bills = [bill()];
  const dates = (entries: Entry[], confirmedOn: string) =>
    forecastItems({ ...base, entries, bills, confirmedOn })
      .filter((i) => i.source === "bill")
      .map((i) => i.date);
  expect(dates([], "2026-06-01")).toEqual(["2026-06-12", "2026-07-10"]);
  expect(dates([], "2026-06-11")).toEqual(["2026-07-10"]);
  expect(dates([tx("Hostly", "2026-06-11", -2000)], "2026-06-01")).toEqual([
    "2026-07-10",
  ]);
  expect(
    dates([invoice("Hostly", "2026-07-08", 2000, "payable")], "2026-06-11"),
  ).toEqual([]);
});

const settings = (extra: Partial<ImportSettings> = {}): ImportSettings => ({
  ...EMPTY_SETTINGS,
  mapping: { title: "Description", date: "Date", amount: "Amount" },
  ...extra,
});
const file = (rows: [string, string, string][]) =>
  rows.map(([Date, Description, Amount]) => ({ Date, Description, Amount }));
const stored = (plan: ReturnType<typeof planImport>) =>
  plan
    .filter((p) => p.status === "new")
    .map((p) => tx("", "", 0, { ...importedTransaction(p, [], "f.csv") }));

test("211 rows import once, importing again adds nothing, and identical rides are both kept", () => {
  const rows = file([
    ...Array.from({ length: 209 }, (_, i): [string, string, string] => [
      `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      `Shop ${i}`,
      `-${i + 1}.10`,
    ]),
    ["2026-05-10", "Taxi", "-3.79"],
    ["2026-05-10", "Taxi", "-3.79"],
  ]);
  const read = readRows(rows, settings(), "EUR");
  expect(read.errors).toEqual([]);
  const plan = planImport(read.rows, [], "a1");
  expect(plan.filter((p) => p.status === "new")).toHaveLength(211);
  const existing = stored(plan);
  expect(new Set(existing.map((e) => e.importKey)).size).toBe(211);
  expect(
    planImport(read.rows, existing, "a1").every(
      (p) => p.status === "duplicate",
    ),
  ).toBe(true);
  // A longer export of the same period adds only what is new.
  const longer = readRows(
    [...file([["2026-05-10", "Taxi", "-3.79"]]), ...rows],
    settings(),
    "EUR",
  );
  expect(
    planImport(longer.rows, existing, "a1").filter((p) => p.status === "new"),
  ).toHaveLength(1);
  // The same row in another account is a different payment.
  expect(planImport(read.rows, existing, "a2")[0].status).toBe("new");
});

test("bank IDs decide duplicates and a changed amount needs review", () => {
  const mapping = { ...settings().mapping, bankId: "ID" };
  const row = (ID: string, Amount: string) => ({
    ID,
    Date: "2026-05-10",
    Description: "Taxi",
    Amount,
  });
  const read = (rows: Record<string, string>[]) =>
    readRows(rows, settings({ mapping }), "EUR").rows;
  const plan = planImport(read([row("x1", "-5"), row("x2", "-5")]), [], "a1");
  expect(plan.map((p) => p.status)).toEqual(["new", "new"]);
  const existing = stored(plan);
  const again = planImport(
    read([row("x1", "-6"), row("x2", "-5"), row("x3", "-5"), row("x3", "-5")]),
    existing,
    "a1",
  );
  expect(again.map((p) => p.status)).toEqual([
    "review",
    "duplicate",
    "new",
    "duplicate",
  ]);
  expect(again[0].blocked).toBe(true);
  // Forgetting to map the ID must not import everything a second time.
  expect(
    planImport(
      readRows([row("x1", "-5")], settings(), "EUR").rows,
      existing,
      "a1",
    )[0].status,
  ).toBe("review");
});

test("a recorded invoice payment is reviewed instead of counted twice", () => {
  const paid = tx("Client · INV-9", "2026-05-20", 12100, {
    accountId: null,
    data: { invoiceId: "i9" },
  });
  const rows = readRows(
    file([
      ["2026-05-02", "Transfer from client", "121.00"],
      ["2026-05-03", "Transfer from client", "121.00"],
    ]),
    settings(),
    "EUR",
  ).rows;
  const plan = planImport(rows, [paid], "a1");
  expect(plan.map((p) => p.status)).toEqual(["review", "new"]);
  expect(plan[0].match).toBe(paid);
});

test("import reads separate money columns, originals and fees, and asks when unsure", () => {
  const row = {
    Date: "8 Dec 2026",
    Description: "Cloudy",
    Out: "€90.40",
    In: "",
    Original: "$100.00",
    Rate: "1.111111",
    Fee: "€0.40",
    State: "Completed",
  };
  const mapping = {
    date: "Date",
    title: "Description",
    moneyOut: "Out",
    moneyIn: "In",
    originalAmount: "Original",
    rate: "Rate",
    fee: "Fee",
    status: "State",
  };
  const read = (extra: Partial<ImportSettings>, rows = [row]) =>
    readRows(rows, settings({ mapping, ...extra }), "EUR");
  expect(read({}).questions).toEqual(["fee"]);
  expect(read({ feeMode: "included" }).rows[0]).toMatchObject({
    date: "2026-12-08",
    amount: -9040,
    original: { currency: "USD", amount: 10000, rate: "1.111111", fee: 40 },
  });
  expect(read({ feeMode: "separate" }).rows[0].amount).toBe(-9080);
  expect(
    planImport(
      read({ feeMode: "included" }, [{ ...row, State: "Pending" }]).rows,
      [],
      "a1",
    )[0],
  ).toMatchObject({ status: "review" });
  expect(
    readRows(file([["01/02/2026", "A", "1.00"]]), settings(), "EUR").questions,
  ).toEqual(["date"]);
  expect(detectDateFormat(["01/02/2026", "13/02/2026"])).toBe("dmy");
  expect(detectDateFormat(["01/02/2026", "01/13/2026"])).toBe("mdy");
  expect(parseDate("2026-02-30", "ymd")).toBeNull();
  expect(
    readRows(file([["2026-01-02", "A", "$1.00"]]), settings(), "EUR").errors,
  ).toHaveLength(1);
  expect(
    suggestMapping(["Date", "Description", "Money out", "Money in"]),
  ).toEqual({
    date: "Date",
    title: "Description",
    moneyOut: "Money out",
    moneyIn: "Money in",
  });
});

test("a Revolut Business export is recognised and read", () => {
  const preset = presetFor([...REVOLUT_BUSINESS.headers, "New column"], [])!;
  expect(preset).toBe(REVOLUT_BUSINESS);
  expect(presetFor(["Date", "Description", "Amount"], [])).toBeUndefined();
  const line = (values: Record<string, string>) => ({
    ...Object.fromEntries(REVOLUT_BUSINESS.headers.map((h) => [h, ""])),
    "Date started (UTC)": "2026-03-04",
    "Date completed (UTC)": "2026-03-05",
    State: "COMPLETED",
    "Payment currency": "EUR",
    "Orig currency": "EUR",
    Fee: "0.00",
    ...values,
  });
  const read = readRows(
    [
      line({
        ID: "a",
        Description: "Cloudy",
        "Orig currency": "USD",
        "Orig amount": "100.00",
        Amount: "-90.00",
        "Total amount": "-90.40",
        "Exchange rate": "1.111111",
        Fee: "0.40",
      }),
      line({
        ID: "b",
        Description: "Bank Fee",
        Reference: "Plan",
        "Total amount": "-7.00",
      }),
      line({
        ID: "c",
        Description: "Bank Fee",
        Reference: "Extras",
        "Total amount": "-3.00",
      }),
      line({
        ID: "d",
        Description: "Taxi",
        State: "PENDING",
        "Date completed (UTC)": "",
        "Total amount": "-11.00",
      }),
      line({
        ID: "e",
        Description: "Dollars",
        "Payment currency": "USD",
        "Total amount": "5.00",
      }),
    ],
    preset.settings,
    "EUR",
  );
  expect([read.errors, read.questions]).toEqual([[], []]);
  // The fee is inside the total, so it is recorded and never taken twice.
  expect(read.rows[0]).toMatchObject({
    date: "2026-03-05",
    amount: -9040,
    original: { currency: "USD", amount: 10000, rate: "1.111111", fee: 40 },
  });
  const plan = planImport(read.rows, [], "a1");
  expect(plan.map((p) => [p.status, Boolean(p.blocked)])).toEqual([
    ["new", false],
    ["new", false],
    ["new", false],
    ["review", false],
    ["review", true],
  ]);
  expect(plan[3].row.date).toBe("2026-03-04");
  // Two fees keep their own names and stay one supplier for rules.
  const saved = plan
    .slice(1, 3)
    .map((p) => ({ ...tx("", "", 0), ...importedTransaction(p, [], "x.csv") }));
  expect(saved.map((e) => e.title)).toEqual([
    "Bank Fee • Plan",
    "Bank Fee • Extras",
  ]);
  expect(unclearSuppliers(saved)).toHaveLength(1);
});

test("5,000 rows are planned quickly", () => {
  const rows = readRows(
    file(
      Array.from({ length: 5000 }, (_, i) => [
        "2026-05-10",
        `Shop ${i % 900}`,
        "-3.79",
      ]),
    ),
    settings(),
    "EUR",
  ).rows;
  const start = performance.now();
  const plan = planImport(rows, [], "a1");
  expect(plan.filter((p) => p.status === "new")).toHaveLength(5000);
  expect(performance.now() - start).toBeLessThan(2000);
});

test("months without transactions are unknown instead of €0", () => {
  const today = new Date().toISOString().slice(0, 10);
  const series = monthlySeries([tx("Sale", today, 1000)], 3);
  expect(series.map((m) => m.income)).toEqual([null, null, 10]);
});

test("there are at most three actions, each with an amount and a date", () => {
  const today = "2026-06-01";
  const entries = [
    invoice("Late client", "2026-05-01", 70000),
    invoice("Later client", "2026-05-02", 60000),
    tx("Mystery", "2026-05-06", -300, { scope: "unclear" }),
  ];
  const position = cashPosition(
    [account],
    entries,
    [check("2026-06-01", 100)],
    today,
  );
  const forecast = buildForecast(
    100,
    forecastItems({
      entries,
      bills: [bill()],
      planned: [],
      confirmedOn: today,
      today,
    }),
    today,
  );
  const actions = weeklyActions({
    position,
    forecast,
    bills: [],
    entries,
    today,
  });
  expect(actions).toHaveLength(3);
  for (const action of actions) {
    expect(action.title + action.reason).toMatch(/€\d/);
    expect(action.title + action.reason).toMatch(/\d{2} \w{3} 2026/);
  }
  expect(actions[0].id).toBe("shortfall");
});
