import { TEST_URL } from "./test-server";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pageSettled } from "./page-helpers";
import { signIn } from "./auth-helpers";
import { company, iso } from "./company-helpers";

const plan = (customer: string, amount: number, months: number) => ({
  customer,
  startDate: iso(-1),
  endDate: null,
  prices: [{ from: iso(-1), amount, months }],
});

test("Stripe is read into plans and payouts, and its key never comes back", async ({
  context,
}) => {
  await signIn(context);
  const c = await company(context);
  const key = "rk_test_InventedKey1234";
  for (const bad of ["sk_test_InventedKey1234", "rk_test_Refused"])
    expect((await c.send("PUT", "stripe", { key: bad })).status()).toBe(400);
  expect((await c.workspace()).stripe).toBeNull();
  expect((await c.send("POST", "stripe/sync")).status()).toBe(404);
  await c.ok("PUT", "stripe", { key });
  const manual = await c.ok("POST", "plans", plan("By hand", 5000, 1));
  await c.ok("POST", "stripe/sync");
  const first = await c.workspace();
  // Reading twice replaces, never adds.
  await c.ok("POST", "stripe/sync");
  const w = await c.workspace();
  const ids = (x: typeof w) => x.plans.map((p) => [p.id, p.prices, p.terms]);
  expect(ids(w)).toEqual(ids(first));
  expect(w.plans.map((p) => p.customer)).toEqual([
    "By hand",
    "Lantern Co",
    "Pebble Shop",
  ]);
  expect(w.payouts).toHaveLength(2);
  expect(w.payouts.find((p) => p.status === "paid")).toMatchObject({
    amount: 21700,
    gross: 22000,
    fees: 300,
  });
  expect(w.stripe).toMatchObject({
    hint: "1234",
    live: false,
    lastError: "",
    skipped: ["Metered Ltd"],
  });
  expect(JSON.stringify(w)).not.toContain("Invented");
  expect(JSON.stringify(w)).not.toContain("keyCipher");
  // Plans from Stripe are changed in Stripe.
  const synced = w.plans.find((p) => p.source === "stripe")!;
  expect((await c.send("DELETE", `plans/${synced.id}`)).status()).toBe(404);
  await c.ok("DELETE", "stripe");
  const after = await c.workspace();
  expect(after.stripe).toBeNull();
  expect(after.payouts).toEqual([]);
  expect(after.plans.map((p) => p.id)).toEqual([manual.id]);
});

test("revenue records stay inside their company", async ({
  context,
  browser,
}) => {
  await signIn(context);
  const mine = await company(context, "Mine"),
    second = await company(context, "Second");
  await mine.ok("PUT", "stripe", { key: "rk_test_InventedKey1234" });
  await mine.ok("POST", "stripe/sync");
  const input = plan("Secret customer", 5000, 1);
  const { id } = await mine.ok("POST", "plans", input);
  await mine.ok("PUT", "tax-reserve", { amount: 4200, date: iso() });
  const before = await mine.workspace();
  for (const [method, path, data] of [
    ["PUT", `plans/${id}`, input],
    ["DELETE", `plans/${id}`, undefined],
    ["POST", "stripe/sync", undefined],
  ] as const)
    expect((await second.send(method, path, data)).status(), path).toBe(404);
  await second.ok("DELETE", "stripe");
  expect(await second.workspace()).toMatchObject({
    plans: [],
    payouts: [],
    stripe: null,
  });

  const other = await browser.newContext({ baseURL: TEST_URL });
  await signIn(other);
  for (const [method, path, data] of [
    ["POST", "plans", input],
    ["PUT", `plans/${id}`, input],
    ["DELETE", `plans/${id}`, undefined],
    ["PUT", "tax-reserve", { amount: 0, date: iso() }],
    ["PUT", "spending-rules", {}],
    ["PUT", "stripe", { key: "rk_test_x" }],
    ["DELETE", "stripe", undefined],
    ["POST", "stripe/sync", undefined],
  ] as const)
    expect(
      (
        await other.request.fetch(`/api/${path}?company=${mine.id}`, {
          method,
          data,
        })
      ).status(),
      path,
    ).toBe(403);
  await other.close();
  expect(await mine.workspace()).toEqual(before);
});

test("the founder sees recurring revenue and asks whether a purchase fits", async ({
  context,
  page,
}) => {
  await signIn(context);
  const c = await company(context);
  await page.goto("/revenue");
  await expect(
    page.getByRole("button", {
      name: /^Monthly recurring revenue: Not enough data/,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add plan" }).click();
  await page.getByRole("textbox", { name: "Customer" }).fill("Willow Bakery");
  await page.getByLabel("Price before tax (EUR)").fill("200");
  await page.getByRole("combobox", { name: "Paid" }).click();
  await page.getByRole("option", { name: "Every year" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(
    page.getByRole("button", { name: /^Monthly recurring revenue: €16.67/ }),
  ).toBeVisible();

  const { id } = await c.ok("POST", "accounts", {
    name: "Main",
    openingBalance: 30000,
    openingDate: iso(-10),
  });
  await c.ok("POST", `accounts/${id}/checks`, { date: iso(), balance: 30000 });
  await page.goto("/spending");
  await page.getByRole("button", { name: "Enter tax set aside" }).click();
  await page.getByLabel(/^VAT and corporation tax/).fill("30");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // €300 − €200 of service still owed − €30 of tax.
  await expect(
    page.getByRole("button", { name: /^Free to spend: €70.00/ }),
  ).toBeVisible();
  const afford = page.getByRole("region", { name: "Can I afford this?" });
  for (const [price, answer] of [
    ["70", "Yes"],
    ["70.01", "No"],
  ]) {
    await afford.getByLabel("Price (EUR)").fill(price);
    await afford.getByRole("button", { name: "Check" }).click();
    await expect(afford.getByRole("status")).toContainText(answer);
  }
  await expect(afford.getByRole("status")).toContainText("-€0.01");

  await page.getByRole("button", { name: "Edit rules" }).click();
  await page.getByLabel("Days to wait after a payout").fill("10");
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect(
    page.getByText("No optional purchase for 10 days after a payout"),
  ).toBeVisible();
});

test("revenue and spending are accessible and fit a phone", async ({
  page,
}) => {
  await page.goto("/overview");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const width of [1440, 320])
    for (const path of ["revenue", "spending"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.screenshot({
        path: `test-results/shots/${path}-${width}.png`,
        fullPage: true,
      });
      await pageSettled(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(
        violations.map((v) => `${v.id}: ${v.nodes[0].html}`),
        `${path} ${width}`,
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        `${path} ${width}`,
      ).toBeLessThanOrEqual(0);
    }
});
