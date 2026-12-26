import { addDays, addMonths, format, startOfMonth } from "date-fns";
import { supplierKey } from "./classification";
import { calculateInvoiceTotals } from "./invoices";
import type { EntryInput, Workspace } from "./types";

/*
 * The sample companies, dated around today. The demo stores them; the landing
 * page shows the first one without storing anything.
 */

export const DEMO_COMPANIES = ["Studio North", "North Ventures"];
const CLIENTS = ["Acme Studio", "Linear", "Vercel", "Layers", "Orbit Digital"];

const iso = (date: Date) => format(date, "yyyy-MM-dd");

export function demoCompany(index: number, now: Date, clients = CLIENTS) {
  const name = DEMO_COMPANIES[index];
  const company = {
    name,
    industry: index ? "Consulting" : "Design & technology",
    currency: "EUR",
    country: "Belgium",
    email: index ? "hello@north.ventures" : "hello@studionorth.design",
    address: "Rue Antoine Dansaert 88\n1000 Brussels, Belgium",
    taxId: "BE 0789.456.123",
    fiscalMonth: 1,
    taxReserve: index ? null : 320000,
    taxReserveDate: index ? null : iso(now),
  };
  const records: EntryInput[] = [];
  const record = (
    kind: EntryInput["kind"],
    title: string,
    date: string,
    amount: number,
    category: string,
    status: string,
    data: Record<string, unknown> = {},
  ) => records.push({ kind, title, date, amount, category, status, data });
  for (let month = 5; month >= 0; month--) {
    const start = startOfMonth(addMonths(now, -month));
    clients.forEach((client, i) => {
      const d = addDays(start, i * 3 + 1);
      if (d <= now)
        record(
          "transaction",
          `${client} · ${i % 2 ? "Monthly retainer" : "Brand & product design"}`,
          iso(d),
          Math.round(
            (580000 + i * 125000 + (5 - month) * 42000) *
              [0.82, 1.1, 0.93, 1.18, 1.02, 1.16][5 - month] *
              (index ? 0.4 : 1),
          ),
          "Client work",
          "completed",
          { counterparty: client, method: "Bank transfer" },
        );
    });
    [
      ["Figma", "Software", 4500],
      ["Notion", "Software", 1800],
      ["Workspace rent", "Office", 180000],
      ["Team payroll", "Payroll", 1240000],
      ["Google Workspace", "Software", 3600],
      ["Accountant", "Professional services", 65000],
    ].forEach(([title, category, cents], i) => {
      const d = addDays(start, i * 2 + 2);
      if (d <= now)
        record(
          "transaction",
          String(title),
          iso(d),
          -Math.round(Number(cents) * (index ? 0.3 : 1)),
          String(category),
          "completed",
          { counterparty: title, method: "Bank transfer" },
        );
    });
  }
  const invoices: [string, string, number, number, string][] = [
    [clients[0], "Brand identity & website", 480000, -5, "sent"],
    [clients[4], "Product design sprint", 325000, -2, "sent"],
    [clients[1], "October design retainer", 650000, 4, "sent"],
    [clients[3], "Website development", 820000, 9, "sent"],
    [clients[2], "Design system consulting", 240000, 12, "draft"],
    [clients[0], "Discovery workshop", 150000, -12, "paid"],
  ];
  invoices.forEach(([client, title, amount, offset, status], i) => {
    const subtotal = Math.round(amount * (index ? 0.5 : 1));
    const lines = [{ description: title, quantity: 1, unitPrice: subtotal }];
    record(
      "invoice",
      title,
      iso(addDays(now, offset)),
      calculateInvoiceTotals(lines, 21).total,
      "Services",
      status,
      {
        client,
        clientEmail: `accounts@${client.toLowerCase().replaceAll(" ", "")}.example`,
        number: `INV-${now.getFullYear()}-${String(24 + i).padStart(3, "0")}`,
        issuedDate: iso(addDays(now, -20 + i)),
        taxRate: 21,
        lines,
        notes: "Thank you for your trust. Payment is due within 30 days.",
        paymentDetails: "IBAN: BE68 5390 0754 7034",
      },
    );
  });
  [
    [
      "Submit quarterly VAT return",
      1,
      "Tax",
      "Review Q3 income, expenses and deductible VAT with your accountant.",
    ],
    [
      "Pay team salaries",
      6,
      "Payroll",
      "Prepare and approve the monthly payroll transfer.",
    ],
    [
      "Monthly bookkeeping review",
      10,
      "Accounting",
      "Reconcile transactions and collect outstanding receipts.",
    ],
    [
      "Prepare annual financial statements",
      28,
      "Annual balance",
      "Compile the balance sheet, profit and loss statement, and supporting documents.",
    ],
    [
      "Renew professional insurance",
      15,
      "Renewal",
      "Review coverage before the policy renews.",
    ],
  ].forEach(([title, offset, category, description]) =>
    record(
      "event",
      String(title),
      iso(addDays(now, Number(offset))),
      0,
      String(category),
      "pending",
      {
        description,
        recurrence:
          category === "Annual balance" || category === "Renewal"
            ? "yearly"
            : "none",
        time: "09:00",
      },
    ),
  );
  [
    [
      "Q4, a little more focused",
      "A few things to keep us moving in the right direction.\n\n• Wrap up the Acme brand launch\n• Make room for two new retainer clients\n• Keep Fridays for internal projects\n• Review our pricing before January",
      "Planning",
      true,
    ],
    [
      "A note for our accountant",
      "For our next bookkeeping review:\n\n1. Check the new equipment depreciation.\n2. Confirm the deductible portion of travel expenses.\n3. Prepare a cash reserve for the annual tax payment.",
      "Finance",
      true,
    ],
    [
      "Ideas worth keeping",
      "A shared resource library for clients.\nA small studio open day in November.\nDocument the design process as we go.",
      "Ideas",
      false,
    ],
    [
      "October team check-in",
      "The team is in a good rhythm. Let’s keep projects small and communication clear.\n\nNext check-in: first Monday of November.",
      "Team",
      false,
    ],
  ].forEach(([title, content, category, pinned]) =>
    record("note", String(title), iso(now), 0, String(category), "active", {
      content,
      pinned,
    }),
  );
  clients.forEach((client, i) =>
    record(
      "contact",
      client,
      iso(now),
      0,
      i % 2 ? "Partner" : "Client",
      "active",
      {
        email: `hello@${client.toLowerCase().replaceAll(" ", "")}.example`,
        person: [
          "Sarah Chen",
          "James Wilson",
          "Emma Davis",
          "Lucas Martin",
          "Sophie Laurent",
        ][i],
        phone: `+32 470 12 34 ${50 + i}`,
        address: "Brussels, Belgium",
      },
    ),
  );
  record(
    "transaction",
    "Corner Bakery",
    iso(now),
    -1840,
    "Meals",
    "completed",
    {
      counterparty: "Corner Bakery",
      method: "Card",
    },
  );
  records.at(-1)!.scope = "personal";
  record(
    "transaction",
    "Card payment 8841",
    iso(now),
    -4200,
    "Uncategorised",
    "completed",
    {
      method: "Card",
    },
  );
  records.at(-1)!.scope = "unclear";
  const opening = 1500000,
    movement = records
      .filter((r) => r.kind === "transaction")
      .reduce((s, r) => s + r.amount, 0);
  const planned = [
    {
      type: "payout",
      title: "Card payments payout",
      project: "",
      amount: 48000,
      date: iso(addDays(now, 5)),
      certainty: "expected",
    },
    {
      type: "other",
      title: "Photography for the new website",
      project: "Website redesign",
      amount: -65000,
      date: iso(addDays(now, 24)),
      certainty: "expected",
    },
    {
      type: "refund",
      title: "Refund requested from a supplier",
      project: "",
      amount: 12000,
      date: iso(addDays(now, 10)),
      certainty: "possible",
    },
  ] as const;
  // Invented customers: a new one, an upgrade, a loss and a yearly plan.
  const plans = (
    [
      ["Maple Studio", 14, null, [[14, 2000, 1]]],
      [
        "Quay Labs",
        9,
        null,
        [
          [9, 2000, 1],
          [1, 5000, 1],
        ],
      ],
      ["Fern & Co", 8, 1, [[8, 5000, 1]]],
      ["Orchard Press", 5, null, [[5, 20000, 12]]],
      ["Tideline", 0, null, [[0, 5000, 1]]],
    ] as const
  ).map(([customer, started, ended, prices]) => {
    const month = (ago: number) => iso(startOfMonth(addMonths(now, -ago)));
    return {
      source: "manual" as const,
      customer,
      currency: "EUR",
      startDate: month(started),
      endDate: ended === null ? null : month(ended),
      prices: prices.map(([ago, amount, months]) => ({
        from: month(ago),
        amount,
        months,
      })),
      terms: [],
    };
  });
  const bills = (
    [
      ["Figma", 4500, 0, "useful", "out"],
      ["Workspace rent", 180000, 2, "essential", "out"],
      ["Team payroll", 1240000, 3, "essential", "out"],
      ["Juniper Books retainer", 90000, 5, "useful", "in"],
    ] as const
  ).map(([supplier, amount, i, importance, direction]) => {
    const day = i * 2 + 2,
      thisMonth = addDays(startOfMonth(now), day),
      next =
        thisMonth > now
          ? thisMonth
          : addDays(startOfMonth(addMonths(now, 1)), day);
    return {
      match: supplierKey(supplier),
      supplier,
      amount: Math.round(amount * (index ? 0.3 : 1)),
      frequency: "monthly" as const,
      nextDate: iso(next),
      anchorDay: day + 1,
      importance,
      direction,
      scope: "business" as const,
      status: "confirmed" as const,
    };
  });
  return {
    company,
    records,
    account: {
      name: "Main account",
      openingBalance: opening,
      openingDate: iso(startOfMonth(addMonths(now, -5))),
    },
    balance: opening + movement,
    planned,
    plans,
    bills,
  };
}

/** Invented names only: a public page must not suggest real customers. */
const SHOWN_CLIENTS = [
  "Harbour Pine",
  "Fern Studio",
  "Quay Labs",
  "Orchard Press",
  "Tideline",
];

/** The first sample company as the app would load it, for previews. */
export function demoWorkspace(now: Date): Workspace {
  const demo = demoCompany(0, now, SHOWN_CLIENTS),
    companyId = "demo",
    accountId = "demo-account",
    timestamp = now.toISOString(),
    withId = <T>(items: readonly T[], prefix: string) =>
      items.map((item, i) => ({ ...item, id: `${prefix}-${i}` }));
  const company = {
    ...demo.company,
    id: companyId,
    logoKey: "",
    directorLoanOpening: null,
    directorLoanDate: null,
    spendingRules: null,
    role: "owner" as const,
  };
  return {
    user: { id: "demo-user", name: "Alex Morgan", email: "" },
    companies: [company],
    company,
    entries: withId(demo.records, "entry").map((entry) => ({
      ...entry,
      companyId,
      accountId: entry.kind === "transaction" ? accountId : null,
      scope: entry.scope ?? "business",
      importKey: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
    accounts: [{ ...demo.account, id: accountId }],
    checks: [
      {
        id: "demo-check",
        accountId,
        date: iso(now),
        balance: demo.balance,
        createdAt: timestamp,
      },
    ],
    rules: [],
    bills: withId(demo.bills, "bill").map((bill) => ({
      ...bill,
      foreignCurrency: "",
      endDate: null,
      project: "",
    })),
    planned: withId(demo.planned, "planned"),
    presets: [],
    plans: withId(demo.plans, "plan").map((plan) => ({
      ...plan,
      externalId: null,
      customerRef: "",
      late: false,
    })),
    payouts: [],
    stripe: null,
    locks: [],
    changes: [],
    deadlines: [],
    tokens: [],
    members: [],
  };
}
