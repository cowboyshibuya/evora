import { test, expect } from "@playwright/test";
import {
  plural,
  requestLocale,
  resolveLocale,
  translate,
} from "../src/lib/i18n";
import { money, shortDate } from "../src/lib/utils";
import { capital } from "../src/lib/utils";
import { freeToSpend } from "../src/lib/cash";
import { DEADLINE_STATUSES, irishTemplates } from "../src/lib/deadlines";
import { IMPORT_FIELDS } from "../src/lib/import";
import { MOVEMENTS } from "../src/lib/revenue";
import {
  CERTAINTIES,
  FREQUENCIES,
  FREQUENCY_NOUNS,
  IMPORTANCE,
  METHOD_OPTIONS,
  methodLabel,
  SCOPE_OPTIONS,
  TRANSACTION_CATEGORIES,
} from "../src/lib/transaction-options";
import { checkCatalog } from "../scripts/check-project";
import fr from "../src/lib/i18n/fr.json" with { type: "json" };

test("system language picks the first supported language and explicit choices win", () => {
  expect(resolveLocale("system", ["fr-CA", "en-US"])).toBe("fr");
  expect(resolveLocale(null, ["de-DE", "fr-BE"])).toBe("fr");
  expect(resolveLocale("system", ["de-DE", "en-GB", "fr-FR"])).toBe("en");
  expect(resolveLocale("en", ["fr-FR"])).toBe("en");
  expect(resolveLocale("fr", ["en-GB"])).toBe("fr");
  expect(resolveLocale("unsupported", ["ja-JP"])).toBe("en");
  expect(requestLocale("en;q=0.3,fr-BE;q=0.9")).toBe("fr");
  expect(requestLocale("fr;q=0,en;q=1")).toBe("en");
  expect(requestLocale(null)).toBe("en");
});

test("French messages preserve interpolation and use French plural rules", () => {
  expect(checkCatalog(fr)).toEqual([]);
  expect(
    translate("Save {name} as a company profile", { name: "Vercel" }, "fr"),
  ).toBe("Enregistrer Vercel comme fiche d’entreprise");
  expect(
    translate(
      "Save {name} as a company profile",
      { name: "{count}<script>" },
      "fr",
    ),
  ).toBe("Enregistrer {count}<script> comme fiche d’entreprise");
  expect(translate("Unknown provider message", {}, "fr")).toBe(
    "Unknown provider message",
  );
  expect(plural(0, "{count} word", "{count} words", {}, "fr")).toBe("0 mot");
  expect(plural(1, "{count} word", "{count} words", {}, "fr")).toBe("1 mot");
  expect(plural(2, "{count} word", "{count} words", {}, "fr")).toBe("2 mots");
  expect(plural(0, "{count} word", "{count} words", {}, "en")).toBe("0 words");
});

test("locale formatting preserves currency, cents, signs and request isolation", async () => {
  expect(money(123456, "EUR", "fr").replace(/\s/g, "")).toBe("1234,56€");
  expect(money(-1299, "USD", "fr")).toContain("-12,99");
  expect(money(123456, "EUR", "en")).toBe("€1,234.56");
  expect(shortDate("2026-11-06", "dd MMM yyyy", "fr")).toBe("06 nov. 2026");
  expect(shortDate("2026-11-06", "dd MMM yyyy", "en")).toBe("06 Nov 2026");
  expect(shortDate("", "dd MMM yyyy", "fr")).toBe("—");
  const results = await Promise.all(
    ["fr", "en", "fr", "en"].map(async (locale) =>
      translate("Settings", {}, locale as "fr" | "en"),
    ),
  );
  expect(results).toEqual(["Paramètres", "Settings", "Paramètres", "Settings"]);
});

test("French PDFs keep invoice identity, recorded amounts and accented labels", async () => {
  const { invoicePdf } = await import("../src/lib/export");
  const { PDFDocument } = await import("pdf-lib");
  const company = {
    id: "local-fixture",
    logoKey: "",
    name: "Fixture Studio",
    industry: "Consulting",
    currency: "EUR",
    country: "Belgium",
    email: "fixture@example.com",
    address: "Brussels",
    taxId: "",
    directorLoanOpening: null,
    directorLoanDate: null,
    taxReserve: null,
    taxReserveDate: null,
    spendingRules: null,
    fiscalMonth: 1,
    role: "owner" as const,
  };
  const entry = {
    id: "local-invoice",
    accountId: null,
    scope: "business" as const,
    importKey: null,
    companyId: company.id,
    kind: "invoice" as const,
    title: "Original description",
    date: "2026-11-20",
    amount: 121000,
    category: "Services",
    status: "sent",
    createdAt: "2026-11-06",
    updatedAt: "2026-11-06",
    data: {
      client: "Original client name",
      clientEmail: "client@example.com",
      number: "INV-FIXTURE",
      issuedDate: "2026-11-06",
      taxRate: 21,
      lines: [
        { description: "Original service", quantity: 1, unitPrice: 100000 },
      ],
    },
  };
  const original = structuredClone(entry);
  const french = await PDFDocument.load(await invoicePdf(entry, company, "fr"));
  const english = await PDFDocument.load(
    await invoicePdf(entry, company, "en"),
  );
  expect(french.getTitle()).toBe("Facture INV-FIXTURE");
  expect(english.getTitle()).toBe("Invoice INV-FIXTURE");
  expect(french.getPageCount()).toBe(1);
  expect(entry).toEqual(original);
});

test("words chosen while the app runs have French messages", () => {
  const spoken = [
    ...TRANSACTION_CATEGORIES,
    ...METHOD_OPTIONS.map((o) => o.label),
    ...SCOPE_OPTIONS.map((o) => o.label),
    ...FREQUENCIES.flatMap((f) => [
      f,
      capital(f),
      `Repeats ${f}`,
      `Every ${FREQUENCY_NOUNS[f]}`,
    ]),
    ...IMPORTANCE.map(capital),
    ...CERTAINTIES,
    ...MOVEMENTS,
    ...DEADLINE_STATUSES,
    ...IMPORT_FIELDS.map((f) => f.label),
    ...irishTemplates("2026-01-15", 1).flatMap((d) => [d.title, d.note]),
    ...freeToSpend(1000, [], "2026-01-15", [], "EUR", null).missing,
  ];
  expect(spoken.filter((message) => !Object.hasOwn(fr, message))).toEqual([]);
});

test("a page and a payment method that share a word stay apart", () => {
  expect(translate("Cash", {}, "fr")).toBe("Trésorerie");
  expect(translate(methodLabel("Cash"), {}, "fr")).toBe("Espèces");
});
