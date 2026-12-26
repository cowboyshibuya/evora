import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pageSettled } from "./page-helpers";
import { signIn } from "./auth-helpers";
import { company, iso } from "./company-helpers";

test("a transaction is set to repeat, tracked, paid and stopped", async ({
  context,
  page,
}) => {
  await signIn(context);
  const c = await company(context);
  await page.goto("/transactions");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await page.getByPlaceholder("e.g. Monthly design retainer").fill("Willow");
  await page.getByLabel("Amount (EUR)", { exact: true }).fill("500");
  await page.getByText("More details").click();
  await page.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Every month" }).click();
  await expect(page.getByText(/^Next on/)).toBeVisible();
  await page.getByLabel("Project (optional)").fill("Retainers");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^(Add|Save|Create)/ })
    .last()
    .click();
  await expect(page.getByText(/Repeats monthly/)).toBeVisible();
  let w = await c.workspace();
  expect(w.bills).toHaveLength(1);
  expect(w.bills[0]).toMatchObject({
    supplier: "Willow",
    amount: 50000,
    direction: "in",
    frequency: "monthly",
    project: "Retainers",
  });

  await page.goto("/upcoming");
  await expect(
    page.getByRole("button", { name: "Willow", exact: true }),
  ).toHaveCount(3);
  await page
    .getByRole("button", { name: /^Mark as received: Willow/ })
    .first()
    .click();
  await expect(page.getByLabel("Amount (EUR)", { exact: true })).toHaveValue(
    "500.00",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^(Add|Save|Create)/ })
    .last()
    .click();
  await expect(
    page.getByRole("button", { name: "Willow", exact: true }),
  ).toHaveCount(2);
  w = await c.workspace();
  // Recording a payment starts no second repeating item.
  expect(w.bills).toHaveLength(1);
  expect(w.entries.filter((e) => e.kind === "transaction")).toHaveLength(2);

  await page.goto("/bills");
  const row = page.getByRole("region", { name: "Money coming in" });
  await row.getByRole("button", { name: "Willow" }).click();
  await page.getByRole("button", { name: "It stopped" }).click();
  await expect(
    page.getByRole("region", { name: "Ended" }).getByText("Willow"),
  ).toBeVisible();
  await page.goto("/upcoming");
  await expect(page.getByText("No future items yet")).toBeVisible();
});

test("repeat requests are checked and stay inside the company", async ({
  context,
}) => {
  await signIn(context);
  const mine = await company(context, "Mine"),
    second = await company(context, "Second");
  const entry = (repeat?: object, extra = {}) => ({
    kind: "transaction",
    title: "Hostly",
    date: iso(),
    amount: -1200,
    category: "Software",
    repeat,
    ...extra,
  });
  const yearly = { id: null, frequency: "yearly", endDate: null };
  const { id } = await mine.ok("POST", "entries", entry(yearly));
  const before = await mine.workspace(),
    billId = before.bills[0].id;
  expect(before.bills[0]).toMatchObject({ direction: "out", amount: 1200 });

  for (const bad of [
    entry({ ...yearly, frequency: "daily" }),
    entry({ ...yearly, endDate: iso(-3) }),
    entry({ ...yearly, endDate: iso(30) }),
    entry(yearly, { scope: "transfer" }),
  ])
    expect((await mine.send("POST", "entries", bad)).status()).toBe(400);
  const stop = { id: billId, frequency: "none", endDate: null };
  expect((await second.send("POST", "entries", entry(stop))).status()).toBe(
    404,
  );
  expect(await mine.workspace()).toEqual(before);
  expect((await second.workspace()).entries).toEqual([]);

  const saved = before.entries.find((e) => e.id === id)!;
  await mine.ok("PUT", `entries/${id}`, {
    ...saved,
    repeat: { id: billId, frequency: "monthly", endDate: iso(200) },
  });
  let after = await mine.workspace();
  expect(after.bills).toHaveLength(1);
  expect(after.bills[0]).toMatchObject({
    frequency: "monthly",
    endDate: iso(200),
  });
  expect(after.bills[0].nextDate < before.bills[0].nextDate).toBe(true);
  // An ordinary edit leaves the repeating item alone.
  await mine.ok("PUT", `entries/${id}`, { ...saved, title: "Hostly plan" });
  await mine.ok("PUT", `entries/${id}`, { ...saved, repeat: stop });
  after = await mine.workspace();
  expect(after.bills[0].status).toBe("cancelled");
});

test("upcoming and repeating screens are accessible and fit a phone", async ({
  page,
}) => {
  await page.goto("/overview");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const width of [1440, 320])
    for (const path of ["upcoming", "bills", "transactions"]) {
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
  await page.goto("/transactions");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await page.getByText("More details").click();
  await page.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Every year" }).click();
  await page.screenshot({ path: "test-results/shots/editor-320.png" });
});
