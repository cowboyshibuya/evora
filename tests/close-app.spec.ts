import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { pageSettled } from "./page-helpers";
import { signIn } from "./auth-helpers";
import { company, iso } from "./company-helpers";
import { TEST_URL } from "./test-server";

const lastMonth = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))
    .toISOString()
    .slice(0, 7);
};
const cost = (title: string, date: string, extra = {}) => ({
  kind: "transaction",
  title,
  date,
  amount: -1000,
  category: "Software",
  ...extra,
});
const rpc = (
  context: BrowserContext,
  token: string,
  method: string,
  params?: unknown,
) =>
  context.request.post("/api/mcp", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data: { jsonrpc: "2.0", id: 1, method, params },
  });

test("changes to a locked month are allowed and logged, on every route", async ({
  context,
}) => {
  await signIn(context);
  const c = await company(context),
    month = lastMonth(),
    day = `${month}-10`;
  const { id: accountId } = await c.ok("POST", "accounts", {
    name: "Main",
    openingBalance: 0,
    openingDate: `${month}-01`,
  });
  const { id } = await c.ok("POST", "entries", cost("Hosting", day));
  await c.ok("POST", "entries", cost("This month", iso()));
  expect((await c.send("POST", `locks/${iso().slice(0, 7)}`)).status()).toBe(
    400,
  );
  await c.ok("POST", `locks/${month}`);
  expect((await c.send("POST", `locks/${month}`)).status()).toBe(409);
  const locked = await c.workspace();
  expect(locked.locks[0]).toMatchObject({
    month,
    snapshot: { expenses: 1000 },
  });
  expect(locked.changes).toEqual([]);

  const entry = locked.entries.find((e) => e.id === id)!;
  await c.ok("PUT", `entries/${id}`, { ...entry, amount: -1500 });
  await c.ok("PUT", `receipts/${id}`, { documentId: null, notNeeded: true });
  await c.ok("POST", "import", {
    accountId,
    filename: "late.csv",
    rows: [
      {
        line: 1,
        title: "Late row",
        date: day,
        amount: -700,
        category: "Uncategorised",
        bankId: "",
      },
    ],
    decisions: {},
  });
  await c.ok("POST", "rules", {
    supplier: "Late row",
    scope: "personal",
    category: "Other",
  });
  await c.ok("POST", `accounts/${accountId}/checks`, { date: day, balance: 5 });
  await c.ok("DELETE", `entries/${id}`);
  // Not in the locked month, so not logged.
  await c.ok("POST", "entries", cost("Also this month", iso()));
  const { changes } = await c.workspace();
  expect(changes.map((x) => `${x.title} ${x.action}`).sort()).toEqual([
    "Balance check added",
    "Hosting changed",
    "Hosting changed",
    "Hosting deleted",
    "Late row added",
    "Late row changed",
  ]);
  expect(changes.every((x) => x.userName && x.month === month)).toBe(true);
});

test("an AI token reads one company, changes nothing and can be revoked", async ({
  context,
  browser,
}) => {
  await signIn(context);
  const mine = await company(context, "Mine"),
    second = await company(context, "Second");
  await mine.ok("POST", "entries", cost("Mine only", iso()));
  await second.ok("POST", "entries", cost("Second only", iso()));
  const { token } = await mine.ok("POST", "tokens", { name: "Assistant" });
  const before = await mine.workspace();
  expect(JSON.stringify(before)).not.toContain(token);

  // No session cookie: the token alone decides.
  const outside = await browser.newContext({ baseURL: TEST_URL });
  for (const bad of ["", "nonsense", `evora_${"0".repeat(64)}`])
    expect((await rpc(outside, bad, "tools/list")).status()).toBe(401);
  // A signed-in browser without the token gets nothing either.
  expect((await rpc(context, "", "tools/list")).status()).toBe(401);
  const hello = await (
    await rpc(outside, token, "initialize", { protocolVersion: "2025-03-26" })
  ).json();
  expect(hello.result.protocolVersion).toBe("2025-03-26");
  const { result } = await (await rpc(outside, token, "tools/list")).json();
  expect(result.tools.length).toBe(5);
  let seen = "";
  for (const tool of result.tools) {
    expect(tool.annotations.readOnlyHint).toBe(true);
    const answer = await (
      await rpc(outside, token, "tools/call", { name: tool.name })
    ).json();
    expect(answer.result.content[0].type, tool.name).toBe("text");
    seen += answer.result.content[0].text;
  }
  expect(seen).toContain("Mine only");
  expect(seen).not.toContain("Second only");
  for (const params of [
    { name: "toString" },
    { name: "delete_transaction" },
    { name: "list_transactions", arguments: { limit: 5000 } },
  ])
    expect(
      (await (await rpc(outside, token, "tools/call", params)).json()).error
        .code,
    ).toBe(-32602);
  // The token does not open the rest of the API.
  expect(
    (
      await outside.request.get(`/api/workspace?company=${mine.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status(),
  ).toBe(401);
  const after = await mine.workspace();
  expect(after.entries).toEqual(before.entries);
  expect(after.tokens[0].lastUsedAt).toBeTruthy();

  expect(
    (await second.send("DELETE", `tokens/${after.tokens[0].id}`)).status(),
  ).toBe(404);
  await mine.ok("DELETE", `tokens/${after.tokens[0].id}`);
  expect((await rpc(outside, token, "tools/list")).status()).toBe(401);
  await outside.close();
});

test("closing records stay inside their company", async ({
  context,
  browser,
}) => {
  await signIn(context);
  const mine = await company(context, "Mine"),
    second = await company(context, "Second");
  const upload = await context.request.post(`/api/upload?company=${mine.id}`, {
    multipart: {
      file: {
        name: "Secret.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("x"),
      },
    },
  });
  const { id: documentId } = await upload.json();
  const { id: entryId } = await mine.ok(
    "POST",
    "entries",
    cost("Secret cost", iso()),
  );
  const deadline = {
    title: "Secret filing",
    date: iso(5),
    status: "filed",
    note: "",
    documentId,
  };
  const { id: deadlineId } = await mine.ok("POST", "deadlines", deadline);
  await mine.ok("PUT", `receipts/${entryId}`, { documentId, notNeeded: false });
  const { id: otherEntry } = await second.ok(
    "POST",
    "entries",
    cost("Own", iso()),
  );
  const before = await mine.workspace();
  for (const [method, path, data] of [
    ["PUT", `deadlines/${deadlineId}`, { ...deadline, documentId: null }],
    ["DELETE", `deadlines/${deadlineId}`, undefined],
    ["POST", "deadlines", deadline],
    ["PUT", `receipts/${entryId}`, { documentId: null, notNeeded: true }],
    ["PUT", `receipts/${otherEntry}`, { documentId, notNeeded: false }],
  ] as const)
    expect((await second.send(method, path, data)).status(), path).toBe(404);
  expect(await (await second.send("GET", "brief")).text()).not.toContain(
    "Secret",
  );

  const other = await browser.newContext({ baseURL: TEST_URL });
  await signIn(other);
  for (const [method, path, data] of [
    ["GET", "brief", undefined],
    ["POST", `locks/${lastMonth()}`, undefined],
    ["POST", "deadlines", deadline],
    ["DELETE", `deadlines/${deadlineId}`, undefined],
    ["PUT", `receipts/${entryId}`, { documentId: null, notNeeded: true }],
    ["POST", "tokens", { name: "x" }],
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

test("the founder closes a month, adds a deadline and exports the pack", async ({
  context,
  page,
}) => {
  await signIn(context);
  const c = await company(context),
    month = lastMonth();
  await c.ok("POST", "entries", cost("Hosting", `${month}-10`));
  await page.goto("/close");
  await expect(page.getByText("1 business cost has no receipt.")).toBeVisible();
  await page.getByRole("combobox", { name: /^Receipt for Hosting/ }).click();
  await page.getByRole("option", { name: "No receipt needed" }).click();
  await expect(page.getByText(/^Every business cost has/)).toBeVisible();
  await page.getByRole("button", { name: "Lock anyway" }).click();
  await expect(page.getByText(/^Locked by/)).toBeVisible();

  await page.goto("/deadlines");
  await page
    .getByRole("button", { name: "Add Corporation tax return (CT1)" })
    .click();
  await page.getByRole("button", { name: "Save deadline" }).click();
  await expect(
    page
      .getByRole("region", { name: "Recorded deadlines" })
      .getByText("To confirm"),
  ).toBeVisible();

  await page.goto("/overview");
  await page.getByRole("button", { name: "CFO brief" }).click();
  await expect(page.getByLabel("Brief", { exact: true })).toContainText(
    "CFO brief for Test Company",
  );
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page
    .getByRole("button", { name: "Download Markdown and JSON" })
    .click();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads.sort().map((n) => n.split(".").at(-1))).toEqual([
    "json",
    "md",
  ]);
  await page.keyboard.press("Escape");

  await page.goto("/reports");
  await page.getByRole("button", { name: "Export report" }).click();
  await page.getByRole("button", { name: /Accountant pack/ }).click();
  await page.getByLabel("From").fill(`${month}-01`);
  await page.getByLabel("To", { exact: true }).fill(`${month}-28`);
  await page.getByRole("button", { name: "Export data" }).click();
  await expect.poll(() => downloads.length).toBe(3);
  expect(downloads.some((n) => n.startsWith("accountant-"))).toBe(true);
});

test("closing screens are accessible and fit a phone", async ({ page }) => {
  await page.goto("/overview");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const width of [1440, 320])
    for (const path of ["close", "deadlines", "overview"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.screenshot({
        path: `test-results/shots/${path || "overview"}-${width}.png`,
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
