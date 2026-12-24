import { expect, type Page } from "@playwright/test";

/** Waits for the page entrance, so contrast is measured on the resting page. */
export const pageSettled = (page: Page) =>
  expect(page.locator(".page-arriving")).toHaveCount(0);
