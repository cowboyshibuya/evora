import { test, expect } from "@playwright/test";
import { websiteOrigin } from "../src/lib/website";
import { profileLogos } from "../src/lib/profiles";
import type { Entry } from "../src/lib/types";
import { iconAddresses, websiteLogo } from "../src/server/website-logo";

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

/** Answers from a list of pages and records every address that was opened. */
function site(pages: Record<string, () => Response>) {
  const opened: string[] = [];
  return {
    opened,
    request: async (url: string) => {
      opened.push(url);
      return pages[url]?.() ?? new Response(null, { status: 404 });
    },
  };
}
const redirect = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });

test("a website is reduced to its public HTTPS origin", () => {
  for (const [input, origin] of [
    ["cloudflare.com", "https://cloudflare.com"],
    [" HTTP://WWW.Cloudflare.com/plans?a=1 ", "https://www.cloudflare.com"],
    ["https://bücher.example", "https://xn--bcher-kva.example"],
  ])
    expect(websiteOrigin(input)).toBe(origin);
  for (const input of [
    "",
    "cloudflare",
    "localhost",
    "localhost.",
    "app.localhost",
    "printer.local",
    "metadata.google.internal",
    "127.0.0.1",
    "0x7f000001",
    "2130706433",
    "169.254.169.254",
    "[::1]",
    "https://[fd00::1]/",
    "example.com:8080",
    "https://user:pass@example.com",
    "ftp://example.com",
    "javascript:alert(1)",
    null,
  ])
    expect(websiteOrigin(input), String(input)).toBeNull();
});

test("the sharpest icon is chosen first and SVG is skipped", () => {
  expect(
    iconAddresses(
      `<link rel="icon" type="image/svg+xml" href="/logo.svg">
       <link rel='shortcut icon' href='/small.ico'>
       <link href=/big.png sizes=192x192 rel=icon>
       <link rel="mask-icon" href="/mask.png">
       <link rel="stylesheet" href="/style.css">
       <link rel="apple-touch-icon" href="//cdn.example.com/touch.png?a=1&amp;b=2">
       <link rel="icon" href="http://insecure.example.com/x.png">`,
      "https://example.com/home",
    ),
  ).toEqual([
    "https://example.com/big.png",
    "https://cdn.example.com/touch.png?a=1&b=2",
    "https://example.com/apple-touch-icon.png",
    "https://example.com/small.ico",
    "https://example.com/favicon.ico",
  ]);
});

test("redirects are followed to public hosts only", async () => {
  const moved = site({
    "https://example.com/": redirect("https://www.example.com/en"),
    "https://www.example.com/en": () =>
      new Response('<link rel="icon" href="icon.png">'),
    "https://www.example.com/icon.png": () => new Response(PNG),
  });
  expect(await websiteLogo("https://example.com", moved.request)).toEqual({
    bytes: PNG,
    type: "image/png",
  });

  const hostile = site({
    "https://example.com/": redirect("https://169.254.169.254/latest"),
    "https://example.com/favicon.ico": redirect("https://localhost/secret"),
    "https://example.com/apple-touch-icon.png": redirect("http://10.0.0.1/"),
  });
  expect(await websiteLogo("https://example.com", hostile.request)).toBeNull();
  expect(hostile.opened.map((url) => new URL(url).hostname)).toEqual([
    "example.com",
    "example.com",
    "example.com",
  ]);

  const loop = site({ "https://example.com/": redirect("/") });
  expect(await websiteLogo("https://example.com", loop.request)).toBeNull();
  expect(loop.opened.length).toBeLessThan(10);
});

test("files that are not small raster images are refused", async () => {
  for (const icon of [
    () => new Response("<svg onload='alert(1)'/>"),
    () => new Response("<html>Not found</html>"),
    () => {
      const large = new Uint8Array(600 * 1024);
      large.set(PNG);
      return new Response(large);
    },
  ])
    expect(
      await websiteLogo(
        "https://example.com",
        site({ "https://example.com/favicon.ico": icon }).request,
      ),
    ).toBeNull();
  // An unreachable site is an answer, not a failure.
  expect(
    await websiteLogo("https://example.com", async () => {
      throw new TypeError("Network error");
    }),
  ).toBeNull();
});

test("a logo follows the linked profile, or the exact name without a link", () => {
  const contact = (id: string, title: string, logoKey?: string) =>
    ({
      id,
      title,
      companyId: "c1",
      kind: "contact",
      data: { logoKey },
    }) as unknown as Entry;
  const logo = profileLogos(
    [contact("p1", "Cloudflare", "k1"), contact("p2", "Acme")],
    "c1",
  );
  expect(logo({ profileId: "p1", name: "Old name" })).toContain("/p1/logo");
  expect(logo({ name: " cloudflare " })).toContain("/p1/logo");
  expect(logo({ profileId: "p2", name: "Cloudflare" })).toBeUndefined();
  expect(logo({ name: "Cloudflare Workers" })).toBeUndefined();
  expect(logo({})).toBeUndefined();
});
