import { publicUrl } from "../lib/website";
import { imageType } from "./images";

const PAGE_LIMIT = 256 * 1024;
const ICON_LIMIT = 512 * 1024;
const MAX_REDIRECTS = 4;
const MAX_ICONS = 5;
const TIMEOUT = 8000;

/**
 * Finds a website's own icon. People type these addresses, so every hop must be
 * a public HTTPS host, and time, size and file type are limited. SVG is left
 * out because it can carry scripts. Returns null when nothing usable is found.
 */
export async function websiteLogo(
  website: string,
  request: (url: string, init: RequestInit) => Promise<Response> = (
    url,
    init,
  ) => fetch(url, init),
) {
  const signal = AbortSignal.timeout(TIMEOUT);
  const open = async (address: string) => {
    let url = publicUrl(address);
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const response = await request(url.href, {
        redirect: "manual",
        signal,
        headers: {
          Accept: "text/html,image/png,image/webp,image/jpeg,image/x-icon",
          "User-Agent": "Mozilla/5.0 (compatible; favicon-fetcher)",
        },
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = publicUrl(location, url.href);
        continue;
      }
      if (response.ok) return { url: url.href, response };
      await response.body?.cancel();
      return null;
    }
    return null;
  };

  let base = website,
    html = "";
  try {
    const page = await open(website);
    if (page) {
      base = page.url;
      html = new TextDecoder().decode(
        (await read(page.response, PAGE_LIMIT)).bytes,
      );
    }
  } catch {
    // A page that cannot be read may still have an icon at a usual address.
  }
  for (const address of iconAddresses(html, base).slice(0, MAX_ICONS)) {
    if (signal.aborted) return null;
    try {
      const icon = await open(address);
      if (!icon) continue;
      const { bytes, complete } = await read(icon.response, ICON_LIMIT),
        type = imageType(bytes);
      if (complete && type) return { bytes, type };
    } catch {
      // Try the next address.
    }
  }
  return null;
}

async function read(response: Response, limit: number) {
  const reader = response.body?.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0,
    complete = true;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    const kept = value.subarray(0, limit - size);
    chunks.push(kept);
    size += kept.length;
    if (kept.length < value.length) {
      complete = false;
      await reader.cancel();
      break;
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, complete };
}

/** Icons the page names, sharpest first, mixed with the usual addresses. */
export function iconAddresses(html: string, base: string) {
  const icons = [
    { href: "/apple-touch-icon.png", size: 48 },
    { href: "/favicon.ico", size: 16 },
  ];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const attribute = (name: string) =>
      tag
        .match(
          new RegExp(
            `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
            "i",
          ),
        )
        ?.slice(1)
        .find((value) => value !== undefined)
        ?.replaceAll("&amp;", "&") ?? "";
    const rel = attribute("rel").toLowerCase().split(/\s+/),
      apple = rel.some((r) => r.startsWith("apple-touch-icon")),
      href = attribute("href");
    if (!href || !(apple || rel.includes("icon"))) continue;
    if (/svg/i.test(attribute("type")) || /\.svg(?:[?#]|$)/i.test(href))
      continue;
    icons.push({
      href,
      size: parseInt(attribute("sizes")) || (apple ? 180 : 32),
    });
  }
  const addresses = icons
    // Beyond this an icon is only a bigger download.
    .sort((a, b) => Math.min(b.size, 192) - Math.min(a.size, 192))
    .map(({ href }) => publicUrl(href, base)?.href)
    .filter((href) => href !== undefined);
  return [...new Set(addresses)];
}
