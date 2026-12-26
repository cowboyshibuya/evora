import { test, expect } from "@playwright/test";
import fr from "../src/lib/i18n/fr.json" with { type: "json" };

test.use({ locale: "fr-BE" });

test("French follows the browser, settings override persists, and system can be restored", async ({
  page,
}) => {
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { name: "Paramètres" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Vue d’ensemble", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Préférences" }).click();
  const french = page.getByRole("radiogroup", { name: "Langue" });
  await expect(french.getByRole("radio", { name: "Système" })).toBeChecked();
  await french.getByRole("radio", { name: "English" }).check();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Preferences" }).click();
  const english = page.getByRole("radiogroup", { name: "Language" });
  await expect(english.getByRole("radio", { name: "English" })).toBeChecked();
  await english.getByRole("radio", { name: "System" }).check();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page).toHaveTitle(
    "Evora — Plus de clarté pour votre entreprise",
  );
});

test("French transactions preserve canonical data and company profile names", async ({
  page,
}) => {
  await page.goto("/transactions");
  await expect(
    page.getByRole("heading", { name: "Transactions" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Ajouter une transaction", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Nouvelle transaction" }),
  ).toBeVisible();
  await dialog.getByRole("radio", { name: "Sorties", exact: true }).check();
  await dialog.getByLabel("Titre", { exact: true }).fill("French test invoice");
  await dialog.getByLabel("Montant (EUR)", { exact: true }).fill("12.99");
  await dialog.getByText("Plus de détails").click();
  await dialog
    .getByRole("combobox", { name: "Mode de paiement", exact: true })
    .click();
  await page.getByRole("option", { name: "Carte", exact: true }).click();
  await expect(
    dialog.getByRole("combobox", {
      name: "Catégorie de transaction",
      exact: true,
    }),
  ).toContainText("Logiciels");
  await dialog
    .getByRole("combobox", { name: "Client ou fournisseur", exact: true })
    .fill("Vercel localisation");
  await dialog
    .getByRole("checkbox", {
      name: "Enregistrer Vercel localisation comme fiche d’entreprise",
    })
    .check();
  await dialog
    .getByRole("button", { name: "Ajouter une transaction", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  const workspace = await (await page.request.get("/api/workspace")).json();
  const record = workspace.entries.find(
    (entry: { title: string }) => entry.title === "French test invoice",
  );
  expect(record.amount).toBe(-1299);
  expect(record.category).toBe("Software");
  expect(record.status).toBe("completed");
  expect(record.data.method).toBe("Card");
  expect(record.data.counterparty).toBe("Vercel localisation");
  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Vercel localisation" }),
  ).toBeVisible();
});

test("French API errors are scoped per request and translated pages reflow on mobile", async ({
  page,
}) => {
  await page.goto("/overview");
  await expect(page.locator(".topbar h1")).toBeVisible();
  const data = {
    kind: "transaction",
    title: "Bad profile",
    date: "2026-11-06",
    amount: -10,
    category: "Software",
    status: "completed",
    data: { profileId: "foreign" },
  };
  const [french, english] = await Promise.all([
    page.request.post("/api/entries", {
      headers: { "Accept-Language": "fr-BE" },
      data,
    }),
    page.request.post("/api/entries", {
      headers: { "Accept-Language": "en-GB" },
      data,
    }),
  ]);
  expect(french.status()).toBe(400);
  expect((await french.json()).error).toBe(
    "Choisissez une fiche d’entreprise dans cet espace de travail.",
  );
  expect((await english.json()).error).toBe(
    "Choose a company profile from this workspace.",
  );
  for (const route of [
    "/invoices",
    "/reports",
    "/calendar",
    "/documents",
    "/notes",
    "/contacts",
    "/settings",
  ]) {
    await page.goto(route);
    await expect(page.locator(".topbar h1")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Préférences" }).click();
  await expect(page.getByRole("radiogroup", { name: "Langue" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Ouvrir la navigation", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Vue d’ensemble", exact: true }),
  ).toBeVisible();
});

test("French CSV headers and decimal amounts import without changing stored categories", async ({
  page,
}) => {
  await page.goto("/transactions");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page
    .getByRole("button", { name: "Importer un CSV", exact: true })
    .click();
  await page.getByLabel("Importer un fichier CSV").setInputFiles({
    name: "releve-fr.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Libellé;Date;Montant;Catégorie\nAbonnement localisé;2026-11-06;-12,99;Software\nPrestation localisée;2026-11-06;20,50;Client work\n",
    ),
  });
  await page
    .getByRole("button", { name: "Importer 2 transactions", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const workspace = await (await page.request.get("/api/workspace")).json();
  const expense = workspace.entries.find(
    (entry: { title: string }) => entry.title === "Abonnement localisé",
  );
  expect(expense.amount).toBe(-1299);
  expect(expense.category).toBe("Software");
  expect(
    workspace.entries.find(
      (entry: { title: string }) => entry.title === "Prestation localisée",
    ).amount,
  ).toBe(2050);
});

test("every page leaves no known English text in French", async ({ page }) => {
  const translated = Object.entries(fr)
    .filter(([english, french]) => english !== french)
    .map(([english]) => english);
  await page.goto("/overview");
  await expect(page.locator(".topbar h1")).toBeVisible();
  // Names stay as typed, even when one is also an English label.
  const { entries, companies } = await (
    await page.request.get("/api/workspace")
  ).json();
  const typed = new Set<string | undefined>([
    ...companies.map((c: { industry: string }) => c.industry),
    ...entries.flatMap(
      (e: { title: string; data: { counterparty?: string } }) => [
        e.title,
        e.data.counterparty,
      ],
    ),
  ]);
  for (const route of [
    "/overview",
    "/cash",
    "/upcoming",
    "/bills",
    "/revenue",
    "/spending",
    "/close",
    "/deadlines",
    "/reports",
    "/transactions",
    "/invoices",
    "/calendar",
    "/documents",
    "/notes",
    "/contacts",
    "/settings",
  ]) {
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.locator(".topbar h1")).toBeVisible();
    const left = await page.locator("main").evaluate((main, keys) => {
      const known = new Set(keys),
        found: string[] = [],
        walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      while (walker.nextNode())
        found.push(walker.currentNode.textContent!.trim());
      for (const element of main.querySelectorAll("[aria-label]"))
        found.push(element.getAttribute("aria-label")!);
      return found.filter((text) => known.has(text));
    }, translated);
    expect
      .soft(
        left.filter((text) => !typed.has(text)),
        route,
      )
      .toEqual([]);
    // Stored words can also hide inside a longer sentence.
    let text = await page.locator("main").innerText();
    for (const name of typed) if (name) text = text.replaceAll(name, "");
    expect
      .soft(text, route)
      .not.toMatch(/\b(weekly|monthly|quarterly|yearly|unclear)\b/);
  }
});
