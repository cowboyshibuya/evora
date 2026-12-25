/**
 * Invented websites, used ONLY by tests/vite.config.ts in place of the network.
 * The app's own address checks, icon choice and storage still run.
 */
import { websiteLogo as findLogo } from "../src/server/website-logo";

const png = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

export const websiteLogo = (website: string) =>
  findLogo(website, async (address) => {
    const { hostname, pathname } = new URL(address);
    if (hostname !== "logo.example.com")
      return new Response(null, { status: 404 });
    return pathname === "/icon.png"
      ? new Response(png)
      : new Response('<link rel="apple-touch-icon" href="/icon.png">');
  });
