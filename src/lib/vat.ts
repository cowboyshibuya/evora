import type { Entry } from "./types";
import { recordedInvoiceTotals } from "./invoices";

export interface VatLine {
  entry: Entry;
  date: string;
  /** What the VAT is charged on. */
  net: number;
  vat: number;
}

/**
 * VAT on sales and purchases recorded in a period, by invoice date. A payment
 * linked to an invoice is skipped, because the invoice already carries its VAT.
 */
export function vatSummary(entries: Entry[], from = "", to = "") {
  const sales: VatLine[] = [],
    purchases: VatLine[] = [];
  /** Business costs where nobody recorded whether there was VAT. */
  const unknown: Entry[] = [];
  for (const entry of entries) {
    const date =
      entry.kind === "invoice"
        ? String(entry.data.issuedDate || entry.date)
        : entry.date;
    if ((from && date < from) || (to && date > to)) continue;
    if (entry.kind === "invoice" && entry.status !== "draft") {
      const { subtotal, tax } = recordedInvoiceTotals(entry);
      (entry.data.direction === "payable" ? purchases : sales).push({
        entry,
        date,
        net: subtotal,
        vat: tax,
      });
    } else if (
      entry.kind === "transaction" &&
      entry.scope === "business" &&
      !entry.data.invoiceId
    ) {
      if (typeof entry.data.vat !== "number") {
        if (entry.amount < 0) unknown.push(entry);
        continue;
      }
      const vat = entry.data.vat;
      (entry.amount < 0 ? purchases : sales).push({
        entry,
        date,
        net: Math.abs(entry.amount) - vat,
        vat,
      });
    }
  }
  const total = (lines: VatLine[]) => lines.reduce((s, l) => s + l.vat, 0);
  const onSales = total(sales),
    onPurchases = total(purchases);
  return {
    sales,
    purchases,
    unknown,
    onSales,
    onPurchases,
    difference: onSales - onPurchases,
  };
}
