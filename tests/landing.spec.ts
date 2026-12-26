import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./auth-helpers";

const reflows = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("the landing page reads without scripts and leads to the demo", async ({
  browser,
  page,
}) => {
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto("/");
  await expect(still.getByRole("heading", { level: 1 })).toHaveText(
    /Know where\s*your money stands\./,
  );
  await expect(
    still.getByText("Evora has no paid plan.", { exact: false }),
  ).toBeAttached();
  await plain.close();

  await page.goto("/");
  // Looking at the page alone creates no session.
  expect(await page.context().cookies()).toEqual([]);
  await expect(
    page.getByRole("link", { name: "Create your account" }),
  ).toHaveAttribute("href", "/auth");
  await page.getByRole("link", { name: "Explore the demo" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.locator(".topbar h1")).toHaveText("Overview");
  // A demo visitor can come back to the landing page.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("accounts and invitations go straight to the workspace", async ({
  page,
}) => {
  await page.goto("/?invite=unknown-token");
  await expect(page).toHaveURL(/\/auth\?invite=unknown-token$/);
  await signIn(page.context());
  await page.goto("/");
  await expect(page).toHaveURL(/\/overview$/);
});

test("L opens the login page, and pictures stay out of the way", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".landing-picture")).toHaveCount(3);
  await expect(page.locator(".landing-picture:not([inert])")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Cash in the bank" }),
  ).toHaveCount(0);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      colorScheme,
    );
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual(
      [],
    );
  }
  const login = page.getByRole("link", { name: "Login" });
  await expect(login).toHaveAttribute("href", "/auth");
  await page.keyboard.press("Control+l");
  await expect(login).toBeVisible();
  await page.keyboard.press("l");
  await expect(page).toHaveURL(/\/auth$/);
  expect(errors).toEqual([]);
});

test.describe("in French", () => {
  test.use({ locale: "fr-BE" });
  test("the page follows the browser language and reflows", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /Sachez où en est\s*votre argent\./,
    );
    await expect(page.locator(".landing-picture")).toHaveCount(3);
    for (const width of [320, 390, 820, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await reflows(page), `${width}px reflow`).toBe(true);
    }
    expect(errors).toEqual([]);
  });
});
