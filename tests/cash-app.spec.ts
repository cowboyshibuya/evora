import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { signIn } from "./auth-helpers";
import { REVOLUT_BUSINESS } from "../src/lib/import";
import type { Workspace } from "../src/lib/types";

const iso = (days = 0) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function company(context: BrowserContext, name = "Test Company") {
  const response = await context.request.post("/api/companies", {
    data: { name, currency: "EUR", country: "Ireland" },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const id = (await response.json()).id as string;
  const send = (method: string, path: string, data?: unknown) =>
    context.request.fetch(`/api/${path}?company=${id}`, { method, data });
  return {
    id,
    send,
    ok: async (method: string, path: string, data?: unknown) => {
      const result = await send(method, path, data);
      expect(result.ok(), `${path}: ${await result.text()}`).toBeTruthy();
      return result.json();
    },
    workspace: async (): Promise<Workspace> =>
      (await context.request.get(`/api/workspace?company=${id}`)).json(),
  };
}
const row = (line: number, title: string, amount: number, date = iso(-3)) => ({
  line,
  title,
  date,
  amount,
  category: "Uncategorised",
  bankId: "",
});

test("the acceptance figures hold through the API, and a statement imports once", async ({
  context,
}) => {
  await signIn(context);
  const c = await company(context);
  const { id: accountId } = await c.ok("POST", "accounts", {
    name: "Main",
    openingBalance: 10000,
    openingDate: iso(-30),
  });
  // Balances are in the company currency, so it is fixed from here on.
  expect(
    (
      await c.send("PUT", "company", {
        ...(await c.workspace()).company,
        currency: "USD",
      })
    ).status(),
  ).toBe(400);
  // 211 rows: €2,500 in and €2,550 out, with two identical rides on one day.
  const rows = [
    row(1, "Client payment", 250000),
    row(2, "City Ride", -1000),
    row(3, "City Ride", -1000),
    ...Array.from({ length: 207 }, (_, i) => row(i + 4, `Shop ${i}`, -1200)),
    row(211, "Last one", -255000 + 2000 + 207 * 1200),
  ];
  const input = { accountId, filename: "statement.csv", rows, decisions: {} };
  expect(await c.ok("POST", "import", input)).toMatchObject({
    added: 211,
    duplicates: 0,
  });
  expect(await c.ok("POST", "import", input)).toMatchObject({
    added: 0,
    duplicates: 211,
  });
  const saved = await c.workspace();
  expect(saved.entries).toHaveLength(211);
  expect(saved.entries.filter((e) => e.title === "City Ride")).toHaveLength(2);
  expect(saved.entries.every((e) => e.scope === "unclear")).toBe(true);
  expect(10000 + saved.entries.reduce((s, e) => s + e.amount, 0)).toBe(5000);

  // A rule learned from one correction applies to what is still unclear.
  expect(
    await c.ok("POST", "rules", {
      supplier: "City Ride",
      scope: "personal",
      category: "Travel",
    }),
  ).toEqual({ updated: 2 });

  // A person's edit cannot rewrite what the bank reported.
  const entry = saved.entries.find((e) => e.title === "Client payment")!;
  await c.ok("PUT", `entries/${entry.id}`, {
    ...entry,
    title: "Renamed",
    scope: "business",
    data: { ...entry.data, imported: { title: "Forged" } },
  });
  const after = (await c.workspace()).entries.find((e) => e.id === entry.id)!;
  expect(after.data.imported).toEqual(entry.data.imported);
  expect((await c.ok("POST", "import", input)).added).toBe(0);
  // The bank's reference is kept beside the supplier's name.
  await c.ok("POST", "import", {
    ...input,
    rows: [{ ...row(1, "Bank Fee", -700), bankId: "x1", reference: "Plan" }],
  });
  expect(
    (await c.workspace()).entries.find((e) => e.title === "Bank Fee • Plan")!
      .data.counterparty,
  ).toBe("Bank Fee");
  expect((await c.send("DELETE", `accounts/${accountId}`)).status()).toBe(400);
});

test("5,000 rows import in one request", async ({ context }) => {
  await signIn(context);
  const c = await company(context);
  const { id: accountId } = await c.ok("POST", "accounts", {
    name: "Main",
    openingBalance: 0,
    openingDate: iso(-400),
  });
  const rows = Array.from({ length: 5000 }, (_, i) =>
    row(i + 1, `Supplier ${i}`, -100 - i, iso(-(i % 365))),
  );
  const start = Date.now();
  expect(
    (
      await c.ok("POST", "import", {
        accountId,
        filename: "big.csv",
        rows,
        decisions: {},
      })
    ).added,
  ).toBe(5000);
  const imported = Date.now();
  expect((await c.workspace()).entries).toHaveLength(5000);
  console.log(
    `5,000 rows: import ${imported - start} ms, load ${Date.now() - imported} ms`,
  );
});

test("an invoice payment is linked to its bank transaction, never added twice", async ({
  context,
}) => {
  await signIn(context);
  const c = await company(context);
  const { id: accountId } = await c.ok("POST", "accounts", {
    name: "Main",
    openingBalance: 0,
    openingDate: iso(-30),
  });
  const { id } = await c.ok("POST", "entries", {
    kind: "invoice",
    title: "Work",
    date: iso(5),
    status: "sent",
    category: "Services",
    data: {
      client: "Harbour Studio",
      number: "INV-1",
      issuedDate: iso(-10),
      taxRate: 0,
      lines: [{ description: "Work", quantity: 1, unitPrice: 50000 }],
    },
  });
  await c.ok("POST", "import", {
    accountId,
    filename: "a.csv",
    rows: [row(1, "Harbour Studio", 50000), row(2, "Other", 40000)],
    decisions: {},
  });
  const { entries } = await c.workspace(),
    bank = (title: string) =>
      entries.find((e) => e.kind === "transaction" && e.title === title)!;
  expect(
    (
      await c.send("POST", `entries/${id}/pay`, {
        transactionId: bank("Other").id,
      })
    ).status(),
  ).toBe(400);
  const pay = { transactionId: bank("Harbour Studio").id };
  await c.ok("POST", `entries/${id}/pay`, pay);
  await c.send("POST", `entries/${id}/pay`, {});
  const paid = (await c.workspace()).entries;
  expect(paid.filter((e) => e.kind === "transaction")).toHaveLength(2);
  expect(paid.find((e) => e.id === id)!.status).toBe("paid");
  expect(paid.find((e) => e.id === pay.transactionId)!.scope).toBe("business");
});

test("one company can never read or change another's finance records", async ({
  context,
  browser,
}) => {
  await signIn(context);
  const mine = await company(context, "Mine"),
    second = await company(context, "Second");
  const { id: accountId } = await mine.ok("POST", "accounts", {
    name: "Secret account",
    openingBalance: 12345,
    openingDate: iso(-30),
  });
  await mine.ok("POST", `accounts/${accountId}/checks`, {
    date: iso(),
    balance: 1,
  });
  const billInput = {
      supplier: "Secret bill",
      amount: 100,
      frequency: "monthly",
      nextDate: iso(3),
      anchorDay: 1,
      importance: "useful",
      scope: "business",
      status: "confirmed",
    },
    plannedInput = {
      type: "refund",
      title: "Secret refund",
      amount: 100,
      date: iso(3),
      certainty: "certain",
    },
    settings = { mapping: {}, dateFormat: "", decimal: "", feeMode: "" };
  const { id: billId } = await mine.ok("POST", "bills", billInput),
    { id: plannedId } = await mine.ok("POST", "planned", plannedInput);
  await mine.ok("POST", "rules", {
    supplier: "Secret",
    scope: "personal",
    category: "Other",
  });
  await mine.ok("POST", "presets", {
    name: "Secret setup",
    headers: ["Date"],
    settings,
  });
  const { id: entryId } = await mine.ok("POST", "entries", {
    kind: "transaction",
    title: "Secret payment",
    date: iso(),
    amount: -100,
    accountId,
  });
  const before = await mine.workspace();
  expect(before.planned[0].certainty).toBe("possible");

  const attacks = (c: { send: typeof mine.send }) =>
    [
      [
        "PUT",
        `accounts/${accountId}`,
        { name: "x", openingBalance: 0, openingDate: iso(-40) },
      ],
      ["DELETE", `accounts/${accountId}`],
      ["POST", `accounts/${accountId}/checks`, { date: iso(), balance: 0 }],
      ["POST", `accounts/${accountId}/assign`],
      [
        "POST",
        "import",
        { accountId, filename: "x", rows: [row(1, "x", 1)], decisions: {} },
      ],
      [
        "POST",
        "entries",
        { kind: "transaction", title: "x", date: iso(), amount: 1, accountId },
      ],
      ["PUT", `bills/${billId}`, billInput],
      ["PUT", `planned/${plannedId}`, plannedInput],
      ["DELETE", `planned/${plannedId}`],
      ["DELETE", `rules/${before.rules[0].id}`],
      ["DELETE", `presets/${before.presets[0].id}`],
    ].map(
      async ([method, path, data]) =>
        [
          `${method} ${path}`,
          (await c.send(method as string, path as string, data)).status(),
        ] as const,
    );
  // The same person, acting in another company.
  for (const [name, status] of await Promise.all(attacks(second)))
    expect(status, name).toBe(404);
  expect(
    await second.ok("POST", "classify", { ids: [entryId], scope: "personal" }),
  ).toEqual({ updated: 0 });
  expect(await second.workspace()).toMatchObject({
    accounts: [],
    checks: [],
    rules: [],
    bills: [],
    planned: [],
    presets: [],
    entries: [],
  });

  // A stranger who names the company directly.
  const other = await browser.newContext({
    baseURL: "http://localhost:3001",
  });
  await signIn(other);
  const send = (method: string, path: string, data?: unknown) =>
    other.request.fetch(`/api/${path}?company=${mine.id}`, {
      method,
      data,
    });
  for (const [name, status] of await Promise.all([
    ...attacks({ send }),
    ...(
      [
        ["POST", "accounts", {}],
        ["POST", "bills", billInput],
        ["POST", "planned", plannedInput],
        ["POST", "rules", {}],
        ["POST", "presets", {}],
        ["POST", "classify", { ids: [entryId], scope: "personal" }],
        ["PUT", "director-loan", { opening: 0, date: iso() }],
      ] as const
    ).map(
      async ([method, path, data]) =>
        [
          `${method} ${path}`,
          (await send(method, path, data)).status(),
        ] as const,
    ),
  ]))
    expect(status, name).toBe(403);
  const stranger = await other.request.get(`/api/workspace?company=${mine.id}`);
  expect(await stranger.text()).not.toContain("Secret");
  await other.close();
  expect(await mine.workspace()).toEqual(before);
});

test("the founder confirms a balance, sees €30 unexplained and imports a file", async ({
  page,
  context,
}) => {
  await signIn(context);
  const c = await company(context);
  await page.goto("/");
  await expect(page.getByText("Not enough data").first()).toBeVisible();
  await page.goto("/cash");
  await page
    .getByRole("button", { name: "Add bank account", exact: true })
    .click();
  await page.getByLabel("Account name").fill("Main");
  await page.getByLabel(/Opening balance/).fill("100");
  await page.getByLabel(/Opening date/).fill(iso(-20));
  await page.getByRole("button", { name: "Add account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Main" })).toBeVisible();

  await page.goto("/transactions");
  const csv = `Date,Description,Amount\n${iso(-9)},Client,"2,500.00"\n${iso(-8)},Rent,"-2,550.00"\n`;
  const upload = async () => {
    await page.getByRole("button", { name: "Import CSV" }).click();
    await page.getByLabel("Import CSV file").setInputFiles({
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
  };
  await upload();
  await page.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await upload();
  await expect(
    page.getByRole("button", { name: "Nothing new to import" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Import CSV" }).click();
  await page.getByLabel("Import CSV file").setInputFiles({
    name: "revolut.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `${REVOLUT_BUSINESS.headers.join(",")}\n${REVOLUT_BUSINESS.headers
        .map(
          (h) =>
            ({
              "Date completed (UTC)": iso(-2),
              ID: "r1",
              State: "COMPLETED",
              Description: "Cloudy",
              "Payment currency": "EUR",
              "Total amount": "-5.00",
            })[h] ?? "",
        )
        .join(",")}\n`,
    ),
  });
  await expect(
    page.getByRole("combobox", { name: "Saved column setup" }),
  ).toContainText("Revolut Business");
  await expect(
    page.getByRole("button", { name: "Import 1 transaction" }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Rent: Personal" }).click();
  await expect(
    page.getByRole("heading", { name: /Always treat Rent as personal/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Always", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  await page.goto("/cash");
  await page.getByRole("button", { name: "Confirm the balance" }).click();
  await page.getByLabel(/Balance in the bank/).fill("20");
  await page.getByRole("button", { name: "Save balance" }).click();
  await expect(page.getByText("€30.00 is unexplained")).toBeVisible();
  const loan = page.getByRole("region", { name: "Director’s loan" });
  await expect(loan).toContainText("€2,550.00");

  await page.goto("/");
  await expect(page.getByText("€30.00 is unexplained in Main")).toBeVisible();
  await page.getByRole("button", { name: /^Cash in the bank: €20.00/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Fact");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /^Lowest point.*€20.00/ }),
  ).toBeVisible();

  // An expected refund is listed and does not move the line.
  await c.ok("POST", "planned", {
    type: "refund",
    title: "Refund from supplier",
    amount: 9900,
    date: iso(4),
    certainty: "expected",
  });
  await c.ok("POST", "bills", {
    supplier: "Cloudy",
    amount: 1600,
    frequency: "yearly",
    nextDate: iso(10),
    anchorDay: Number(iso(10).slice(8)),
    importance: "essential",
    scope: "business",
    status: "confirmed",
  });
  await page.goto("/cash");
  const forecast = page.getByRole("region", { name: "Forecast" });
  await expect(forecast).toContainText("Lowest point: €4.00");
  await expect(forecast).toContainText("the day Cloudy is due");
  await expect(forecast).toContainText("Refund from supplier");
  await expect(forecast).toContainText("Possible");
});

test("the new screens are accessible and fit a phone", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const width of [1440, 320])
    for (const path of ["", "cash", "bills", "transactions", "reports"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${path}`);
      await expect(page.locator("main h1")).toBeVisible();
      if (path === "reports")
        await page.getByRole("tab", { name: "Cash flow" }).click();
      await page.screenshot({
        path: info.outputPath(`${path || "overview"}-${width}.png`),
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${path} at ${width}`,
      ).toBe(true);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(
        violations.map((v) => [v.id, v.nodes.map((n) => n.html)]),
        `${path} at ${width}`,
      ).toEqual([]);
    }
});
