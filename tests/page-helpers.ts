import { expect, type Page } from "@playwright/test";

/** Waits for the page entrance, so contrast is measured on the resting page. */
export const pageSettled = (page: Page) =>
  expect(page.locator(".page-arriving")).toHaveCount(0);

/** Settings and help live in the profile menu at the foot of the sidebar. */
export async function openSettings(page: Page, tab?: string) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  if (tab) await page.getByRole("tab", { name: tab }).click();
}
