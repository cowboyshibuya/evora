import { test, expect } from "@playwright/test";
import {
  checkCatalog,
  checkInventory,
  checkSource,
  requiredPaths,
} from "../scripts/check-project";

test("translation guard rejects visible prose, missing keys and mismatched arguments", () => {
  expect(
    checkSource(
      "src/components/sample.tsx",
      "export function Sample(){return <button>Delete everything</button>}",
    ),
  ).toContainEqual(expect.stringContaining("translate visible JSX copy"));
  expect(
    checkSource(
      "src/components/sample.tsx",
      'export function Sample(){return <button aria-label="Delete everything"/>}',
    ),
  ).toContainEqual(
    expect.stringContaining("translate accessible/display copy"),
  );
  expect(
    checkSource(
      "src/components/sample.tsx",
      'export function Sample(){return <button>{t("Missing message")}</button>}',
    ),
  ).toContainEqual(expect.stringContaining("missing French message"));
  expect(
    checkSource(
      "src/components/sample.tsx",
      'export function Sample(){return <button>{t("Save {name}", { wrong: "A" })}</button>}',
      { "Save {name}": "Enregistrer {name}" },
    ),
  ).toContainEqual(expect.stringContaining("arguments do not match"));
  expect(
    checkSource(
      "src/components/sample.tsx",
      'export function Sample(){return <button>{t("Save {name}")}</button>}',
      { "Save {name}": "Enregistrer {name}" },
    ),
  ).toContainEqual(expect.stringContaining("needs interpolation"));
  expect(checkCatalog({ "Save {name}": "Enregistrer {person}" })).toEqual([
    "Translation placeholders differ: Save {name}",
  ]);
  expect(checkCatalog({ Save: " " })).toEqual([
    "Empty French translation: Save",
  ]);
});

test("guards accept translated copy, user data, canonical values and semantic styling", () => {
  expect(
    checkSource(
      "src/components/sample.tsx",
      'export function Sample({ name }) { const status = "completed"; return <button className="text-primary" aria-label={t("Save")}><span>{name}</span>{t("Save {name}", { name })}</button> }',
      { Save: "Enregistrer", "Save {name}": "Enregistrer {name}" },
    ),
  ).toEqual([]);
  expect(checkCatalog({ "Save {name}": "Enregistrer {name}" })).toEqual([]);
  expect(
    checkSource(
      "src/styles.css",
      ".button { transition: opacity 150ms; color: var(--primary); }",
    ),
  ).toEqual([]);
  expect(checkInventory(requiredPaths)).toEqual([]);
});

test("harness fails on stale inventories, malformed source, foreign runners and duplicate primitives", () => {
  expect(
    checkInventory(requiredPaths.filter((path) => path !== "DESIGN.md")),
  ).toEqual(["Missing harness source: DESIGN.md"]);
  expect(
    checkSource("src/components/broken.tsx", "export function Broken( {"),
  ).toContainEqual(expect.stringContaining("cannot be parsed"));
  expect(
    checkSource(
      "src/components/duplicate.tsx",
      'import * as Dialog from "@radix-ui/react-dialog"',
    ),
  ).toContainEqual(expect.stringContaining("shared UI primitives"));
  expect(
    checkSource(
      "src/components/ui/dialog.tsx",
      'import * as Dialog from "@radix-ui/react-dialog"',
    ),
  ).toEqual([]);
  expect(
    checkSource("tests/wrong.spec.ts", 'import { test } from "bun:test"'),
  ).toContainEqual(expect.stringContaining("existing @playwright/test runner"));
  expect(
    checkSource(
      "tests/right.spec.ts",
      'import { test, expect } from "@playwright/test"; test("case", () => expect(1).toBe(1))',
    ),
  ).toEqual([]);
  expect(
    checkSource("src/styles.css", ".button { transition: all 150ms; }"),
  ).toContainEqual(expect.stringContaining("name transition properties"));
  expect(
    checkSource("src/lib/navigation.ts", 'const label = t("Save")'),
  ).toContainEqual(expect.stringContaining("module scope"));
  expect(
    checkSource(
      "src/components/domain.tsx",
      'export function Form(){ const row = { status: t("Paid") }; return null }',
    ),
  ).toContainEqual(expect.stringContaining("keep domain values canonical"));
  expect(
    checkSource(
      "src/components/color.tsx",
      'export function Form(){ return <div style={{ color: "#ff0000" }} /> }',
    ),
  ).toContainEqual(expect.stringContaining("semantic color tokens"));
  expect(
    checkSource(
      "src/components/count.tsx",
      'export function Count(){return plural(2, "Missing singular", "Missing plural")}',
    ),
  ).toHaveLength(2);
  expect(
    checkSource(
      "src/server/api.ts",
      'function action(){ fail(400, "Missing API error"); }',
    ),
  ).toContainEqual(expect.stringContaining("missing French API error"));
  expect(
    checkSource(
      "src/server/api.ts",
      'function action(){ fail(400, "Sign in to continue."); }',
    ),
  ).toEqual([]);
});
