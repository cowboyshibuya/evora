import type { Entry, EntryInput, TransactionRule } from "./types";
import { profileName } from "./profiles";

export const supplierName = (entry: Pick<EntryInput, "title" | "data">) =>
  String(entry.data.counterparty || entry.title).trim();

const COMPANY_WORDS = new Set(["com", "inc", "ltd", "limited"]);
/**
 * Groups the ways a bank writes one supplier: "TUNEBOX*p4a5", "Tunebox P47d"
 * and "Tunebox.com" all become "tunebox". Reference codes contain digits, so
 * those words go. Falls back to the full name when nothing else is left.
 */
export function supplierKey(name: string) {
  const words = profileName(name.normalize("NFKC"))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ");
  const kept = words.filter(
    (word, i) =>
      !/\d/.test(word) &&
      word !== words[i - 1] &&
      !(i > 0 && (COMPANY_WORDS.has(word) || word.length === 1)),
  );
  return (kept.length ? kept : words).join(" ") || profileName(name);
}

export function findRule(name: string, rules: TransactionRule[]) {
  const key = supplierKey(name);
  return rules.find((rule) => rule.match === key);
}

/** Unclear transactions grouped by supplier, largest total first. */
export function unclearSuppliers(entries: Entry[]) {
  const groups = new Map<string, { supplier: string; entries: Entry[] }>();
  for (const entry of entries) {
    if (entry.kind !== "transaction" || entry.scope !== "unclear") continue;
    const supplier = supplierName(entry),
      key = supplierKey(supplier),
      group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { supplier, entries: [entry] });
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      ...group,
      total: group.entries.reduce((s, e) => s + e.amount, 0),
      size: group.entries.reduce((s, e) => s + Math.abs(e.amount), 0),
    }))
    .sort((a, b) => b.size - a.size);
}
