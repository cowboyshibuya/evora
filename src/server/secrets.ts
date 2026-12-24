import { env } from "cloudflare:workers";
import { fail } from "./http";

const text = new TextEncoder();
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function encryptionKey() {
  const secret =
    env.BETTER_AUTH_SECRET ||
    (import.meta.env.DEV ? "evora-local-development-secret" : "");
  if (!secret) fail(500, "Encryption is not configured.");
  const material = await crypto.subtle.importKey(
    "raw",
    text.encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(),
      info: text.encode("evora integration tokens"),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** The company id is authenticated, so a token cannot be moved to another. */
export async function encryptToken(token: string, companyId: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: text.encode(companyId) },
    await encryptionKey(),
    text.encode(token),
  );
  return `${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}
export async function decryptToken(stored: string, companyId: string) {
  const [iv, cipher] = stored.split(".").map(fromBase64);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: text.encode(companyId) },
    await encryptionKey(),
    cipher,
  );
  return new TextDecoder().decode(plain);
}
