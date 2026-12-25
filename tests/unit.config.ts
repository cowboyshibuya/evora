import { defineConfig } from "@playwright/test";
import applicationTests from "../playwright.config.ts";

// These checks run during Workers Builds without installing a browser.
export default defineConfig({
  ...applicationTests,
  testDir: ".",
  testMatch: [
    "cash.spec.ts",
    "close.spec.ts",
    "repeating.spec.ts",
    "revenue.spec.ts",
    "domain.spec.ts",
    "website-logo.spec.ts",
    "migrations.spec.ts",
    "deployment.spec.ts",
    "localization-unit.spec.ts",
    "harness.spec.ts",
  ],
  webServer: undefined,
  reporter: "list",
  outputDir: "../test-results/unit",
});
