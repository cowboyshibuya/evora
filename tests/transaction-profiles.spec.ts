import { test, expect } from "@playwright/test";
import { signIn, TEST_ORIGIN } from "./auth-helpers";
import { company, iso } from "./company-helpers";

test("system theme, saved appearance, collapsed navigation and mobile navigation", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/settings");
  await expect(page.locator(".topbar h1")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("tab", { name: "Preferences" }).click();
  const theme = page.getByRole("radiogroup", { name: "Theme" });
  await expect(theme.getByRole("radio", { name: "System" })).toBeChecked();
  await theme.getByRole("radio", { name: "Light" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(page.locator(".sidebar")).toBeHidden();
  await expect(page.locator(".main-shell")).toHaveCSS("margin-left", "0px");
  await page.reload();
  await expect(page.locator(".topbar h1")).toBeVisible();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.keyboard.press("Control+b");
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Collapse sidebar", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page).toHaveURL(/transactions/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.locator(".sidebar")).toHaveCSS("width", "232px");
  await expect(
    page
      .locator(".sidebar")
      .getByRole("button", { name: "Close navigation", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("link", { name: "Transactions", exact: true }),
  ).toBeVisible();
  // Escape closes an open menu first, then the drawer, and focus returns.
  await page.getByRole("button", { name: "Switch company" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Search workspace" }),
  ).toBeVisible();
});

test("transactions save reusable company profiles, suggest by keyboard and preserve overrides", async ({
  page,
}) => {
  await page.goto("/transactions");
  await expect(page.locator(".topbar h1")).toBeVisible();
  const company = `Vercel ${Date.now()}`;
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".dialog-heading .sr-only")).toHaveCSS(
    "position",
    "absolute",
  );
  await dialog.getByRole("radio", { name: "Money out" }).check();
  await dialog.getByLabel("Title", { exact: true }).fill("Hosting invoice");
  await dialog.getByLabel(/^Amount/).fill("20");
  await dialog
    .getByRole("combobox", { name: "Client or supplier" })
    .fill(company);
  await dialog
    .getByRole("checkbox", { name: `Save ${company} as a company profile` })
    .check();
  await dialog
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  let workspace = await (await page.request.get("/api/workspace")).json();
  const profile = workspace.entries.find(
    (e: { title: string }) => e.title === company,
  );
  expect(profile.kind).toBe("contact");
  const record = workspace.entries.find(
    (e: { title: string }) => e.title === "Hosting invoice",
  );
  expect(record.data.profileId).toBe(profile.id);
  expect(profile.data.transactionCategory).toBe("Software");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await dialog.getByRole("radio", { name: "Money out" }).check();
  const supplier = dialog.getByRole("combobox", { name: "Client or supplier" });
  await supplier.fill("V");
  await expect(
    dialog.getByRole("option", { name: `${company} Supplier` }),
  ).toBeVisible();
  await supplier.fill(company);
  await supplier.press("ArrowDown");
  await supplier.press("Enter");
  await expect(supplier).toHaveValue(company);
  await dialog.getByLabel("Title", { exact: true }).fill("Hosting renewal");
  await dialog.getByLabel(/^Amount/).fill("25");
  await dialog
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  workspace = await (await page.request.get("/api/workspace")).json();
  expect(
    workspace.entries.filter(
      (e: { kind: string; title: string }) =>
        e.kind === "contact" && e.title === company,
    ),
  ).toHaveLength(1);
  expect(
    workspace.entries.find(
      (e: { title: string }) => e.title === "Hosting renewal",
    ).data.profileId,
  ).toBe(profile.id);
  const response = await page.request.post("/api/entries", {
    data: {
      kind: "transaction",
      title: "Invalid profile",
      date: "2026-11-01",
      amount: -2000,
      category: "Software",
      status: "completed",
      data: { counterparty: company, profileId: "another-company-profile" },
    },
  });
  expect(response.status()).toBe(400);
});

test("invoice profiles carry through payments and reject links across companies", async ({
  page,
}) => {
  await page.goto("/overview");
  await expect(page.locator(".topbar h1")).toBeVisible();
  const workspace = await (await page.request.get("/api/workspace")).json();
  const title = `Profile client ${Date.now()}`;
  const input = {
    kind: "invoice",
    title: "Consulting",
    date: "2026-11-10",
    amount: 10000,
    category: "Services",
    status: "sent",
    data: {
      direction: "receivable",
      client: title,
      clientEmail: "hello@example.com",
      issuedDate: "2026-11-01",
      number: `TEST-${Date.now()}`,
      taxRate: 0,
      lines: [{ description: "Consulting", quantity: 1, unitPrice: 10000 }],
      saveProfile: true,
    },
  };
  const response = await page.request.post("/api/entries", { data: input });
  expect(response.ok(), await response.text()).toBe(true);
  const { id } = await response.json();
  let updated = await (await page.request.get("/api/workspace")).json();
  const profile = updated.entries.find(
    (e: { title: string }) => e.title === title,
  );
  expect(profile.data.email).toBe("hello@example.com");
  expect(profile.data.transactionCategory).toBe("Client work");
  expect((await page.request.post(`/api/entries/${id}/pay`)).ok()).toBe(true);
  updated = await (await page.request.get("/api/workspace")).json();
  const payment = updated.entries.find(
    (e: { id: string }) => e.id === `payment_${id}`,
  );
  expect(payment.data.profileId).toBe(profile.id);
  const otherCompany = workspace.companies.find(
    (c: { id: string }) => c.id !== workspace.company.id,
  );
  expect(otherCompany).toBeTruthy();
  const foreign = await page.request.post(
    `/api/entries?company=${otherCompany.id}`,
    {
      data: {
        kind: "transaction",
        title: "Foreign link",
        date: "2026-11-01",
        amount: 100,
        category: "Sales",
        status: "completed",
        data: { counterparty: title, profileId: profile.id },
      },
    },
  );
  expect(foreign.status()).toBe(400);
});

test("a vendor's website gives its logo to transactions, repeating payments, invoices and contacts", async ({
  page,
  browser,
}) => {
  const headers = { Origin: TEST_ORIGIN };
  await signIn(page.context());
  const vendor = await company(page.context(), "Logo Company");
  await page.goto("/transactions");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Money out" }).check();
  await dialog.getByLabel("Title", { exact: true }).fill("Domain renewal");
  await dialog.getByLabel(/^Amount/).fill("12");
  await dialog
    .getByRole("combobox", { name: "Client or supplier" })
    .fill("Cloudflare");
  await dialog.getByRole("checkbox", { name: /^Save Cloudflare/ }).check();
  const website = dialog.getByLabel("Website (optional)");
  await website.fill("localhost");
  const add = dialog.getByRole("button", {
    name: "Add transaction",
    exact: true,
  });
  await add.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Enter a public website",
  );
  await website.fill("logo.example.com/pricing");
  await add.click();
  await expect(dialog).toBeHidden();
  const logo = page.locator(".avatar-party img");
  await expect(
    page.getByRole("row", { name: /Domain renewal/ }).locator(logo),
  ).toBeVisible();

  const find = async () =>
    (await vendor.workspace()).entries.find(
      (e) => e.kind === "contact" && e.title === "Cloudflare",
    )!;
  const profile = await find();
  expect(profile.data.website).toBe("https://logo.example.com");
  const key = profile.data.logoKey;
  expect(key).toBeTruthy();
  const { entries } = await vendor.workspace();
  expect(
    entries.find((e) => e.kind === "transaction")!.data.website,
  ).toBeUndefined();

  await vendor.ok("POST", "bills", {
    supplier: "Cloudflare",
    amount: 1200,
    frequency: "monthly",
    nextDate: iso(10),
    anchorDay: 1,
    importance: "useful",
    scope: "business",
    status: "confirmed",
  });
  await vendor.ok("POST", "entries", {
    kind: "invoice",
    title: "Hosting",
    date: iso(20),
    category: "Software",
    status: "draft",
    data: {
      direction: "payable",
      client: "Cloudflare",
      clientEmail: "billing@example.com",
      number: "CF-1",
      taxRate: 0,
      lines: [{ description: "Hosting", quantity: 1, unitPrice: 1200 }],
    },
  });
  await page.goto("/bills");
  await expect(
    page.getByRole("row", { name: /Cloudflare/ }).locator(logo),
  ).toBeVisible();
  await page.goto("/invoices");
  await page.getByRole("combobox", { name: "Invoice direction" }).click();
  await page.getByRole("option", { name: "Supplier bills" }).click();
  await expect(
    page.getByRole("row", { name: /CF-1/ }).locator(logo),
  ).toBeVisible();
  await page.goto("/contacts");
  await expect(
    page.getByRole("row", { name: /Cloudflare/ }).locator(logo),
  ).toBeVisible();

  // A row with a logo keeps the height of a row with initials.
  await vendor.ok("POST", "entries", {
    kind: "contact",
    title: "No Logo Ltd",
    date: iso(),
    category: "Supplier",
    status: "active",
  });
  await page.reload();
  const heights = await Promise.all(
    [/Cloudflare/, /No Logo Ltd/].map(
      async (name) =>
        (await page
          .getByRole("row", { name })
          .locator("td")
          .first()
          .boundingBox())!.height,
    ),
  );
  expect(Math.abs(heights[0] - heights[1])).toBeLessThan(1);

  // Refreshing replaces the stored file; the browser cannot choose the key.
  await page.getByRole("button", { name: "Cloudflare", exact: true }).click();
  await dialog.getByRole("button", { name: "Refresh logo" }).click();
  await expect(
    page.getByText("Logo updated from logo.example.com."),
  ).toBeVisible();
  const refreshed = await find();
  expect(refreshed.data.logoKey).not.toBe(key);
  const save = (data: Record<string, unknown>) =>
    vendor.ok("PUT", `entries/${profile.id}`, {
      ...refreshed,
      data: { ...refreshed.data, ...data },
    });
  await save({ logoKey: "another-company/logos/secret", phone: "1" });
  expect((await find()).data.logoKey).toBe(refreshed.data.logoKey);

  // Viewers see logos but cannot fetch; other companies see nothing.
  const other = await browser.newContext({
    baseURL: TEST_ORIGIN,
    extraHTTPHeaders: headers,
  });
  const { email } = await signIn(other);
  const path = `/api/entries/${profile.id}/logo?company=${vendor.id}`;
  expect((await other.request.get(path)).status()).toBe(403);
  const invitation = await vendor.ok("POST", "invitations", {
    email,
    role: "viewer",
  });
  await other.request.post("/api/invitations/accept", {
    data: { token: new URL(invitation.url).searchParams.get("invite") },
  });
  const image = await other.request.get(path);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  expect(image.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await other.request.post(path)).status()).toBe(403);
  await other.close();

  // A new website drops the old logo, and finding none is not an error.
  await save({ website: "nothing.example.com" });
  expect((await find()).data.logoKey).toBeUndefined();
  expect((await page.request.get(path)).status()).toBe(404);
  expect(await vendor.ok("POST", `entries/${profile.id}/logo`)).toEqual({
    found: false,
    website: "https://nothing.example.com",
  });
});
