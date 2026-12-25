const PRIVATE_NAME =
  /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|invalid|home\.arpa)$/;

/**
 * An address the server may open: HTTPS on the default port of a named public
 * host. Rejects IP addresses in every notation, because URL parsing has already
 * turned forms such as 0x7f000001 into 127.0.0.1.
 */
export function publicUrl(value: string, base?: string) {
  if (!URL.canParse(value, base)) return null;
  const url = new URL(value, base),
    host = url.hostname.replace(/\.$/, "");
  return url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    /\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(host) &&
    !PRIVATE_NAME.test(host)
    ? url
    : null;
}

/** "cloudflare.com/plans" becomes "https://cloudflare.com". */
export function websiteOrigin(input: unknown) {
  if (typeof input !== "string") return null;
  const value = input.trim().replace(/^http:\/\//i, "https://");
  if (!value) return null;
  return (
    publicUrl(
      /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`,
    )?.origin ?? null
  );
}
