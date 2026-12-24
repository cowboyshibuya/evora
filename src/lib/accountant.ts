import type { Entry, FinanceWorkspace } from "./types";
import {
  accountTransactions,
  cashStatement,
  directorLoan,
  latestCheck,
} from "./cash";
import { minorToInput } from "./money";
import { prepaidRevenue } from "./revenue";
import { csv } from "./csv";
import { vatSummary } from "./vat";

/** Documents behind the period, with the file name used in the export. */
export function receiptsFor(entries: Entry[], from: string, to: string) {
  const documents = new Map(
      entries.filter((e) => e.kind === "document").map((e) => [e.id, e]),
    ),
    files = new Map<string, string>();
  for (const e of entries) {
    const document = documents.get(String(e.data.receiptId));
    if (e.kind === "transaction" && document && e.date >= from && e.date <= to)
      files.set(
        document.id,
        `receipts/${e.date}-${document.id.slice(0, 6)}-${document.title.replace(/[/\\:*?"<>|]/g, "_")}`,
      );
  }
  return files;
}

/** One CSV per question an accountant asks, for any period. */
export function accountantFiles(
  workspace: FinanceWorkspace,
  from: string,
  to: string,
): { name: string; content: string }[] {
  const { accounts, entries, checks, plans, company } = workspace,
    currency = company!.currency,
    amount = (minor: number | null | undefined) =>
      minor == null ? "" : minorToInput(minor, currency),
    receipts = receiptsFor(entries, from, to),
    invoices = new Map(
      entries.filter((e) => e.kind === "invoice").map((e) => [e.id, e]),
    );
  const ledger = entries
    .filter((e) => e.kind === "transaction" && e.date >= from && e.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
  const accountName = (e: Entry) =>
    accounts.find((a) => a.id === e.accountId)?.name ?? "";
  const loan = directorLoan(
    entries.filter((e) => e.date <= to),
    company!.directorLoanOpening,
    company!.directorLoanDate,
  );
  let running = company!.directorLoanOpening;
  const loanRows = [...loan.transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      if (running !== null) running += e.amount;
      return {
        Date: e.date,
        Description: e.title,
        Amount: amount(e.amount),
        "Balance after": running === null ? "Not known" : amount(running),
      };
    })
    .filter((row) => row.Date >= from);
  const prepaid = prepaidRevenue(plans, currency, to),
    vat = vatSummary(entries, from, to);
  const vatRows = (side: string, lines: typeof vat.sales) =>
    lines.map((l) => ({
      Side: side,
      Date: l.date,
      Description: l.entry.title,
      Reference: String(l.entry.data.number || ""),
      Net: amount(l.net),
      VAT: amount(l.vat),
      Total: amount(l.net + l.vat),
    }));
  return [
    {
      name: "ledger.csv",
      content: csv(
        [
          "Date",
          "Description",
          "Supplier or client",
          "Category",
          "Counts as",
          "Bank account",
          "Amount",
          "VAT in amount",
          "Original currency",
          "Original amount",
          "Bank fee",
          "Invoice",
          "Receipt",
          "Bank ID",
        ],
        ledger.map((e) => {
          const original = (e.data.original || {}) as {
              currency?: string;
              amount?: number;
              fee?: number;
            },
            bank = e.data.imported as { bankId?: string } | undefined;
          return {
            Date: e.date,
            Description: e.title,
            "Supplier or client": String(e.data.counterparty || ""),
            Category: e.category,
            "Counts as": e.scope,
            "Bank account": accountName(e),
            Amount: amount(e.amount),
            "VAT in amount": amount(e.data.vat as number | undefined),
            "Original currency": original.currency || "",
            "Original amount":
              original.amount === undefined
                ? ""
                : minorToInput(original.amount, original.currency),
            "Bank fee": amount(original.fee),
            Invoice: String(
              invoices.get(String(e.data.invoiceId))?.data.number || "",
            ),
            Receipt:
              receipts.get(String(e.data.receiptId)) ??
              (e.data.noReceipt === true ? "Not needed" : ""),
            "Bank ID": bank?.bankId || "",
          };
        }),
      ),
    },
    {
      name: "balances.csv",
      content: csv(
        [
          "Bank account",
          "Opening balance",
          "Money in",
          "Money out",
          "Transfers",
          "Closing balance",
          "Bank showed",
          "On",
          "Unexplained",
        ],
        accounts
          .filter((a) => a.openingDate <= to)
          .map((account) => {
            const s = cashStatement([account], entries, from, to)!,
              check = latestCheck(
                account.id,
                checks.filter((c) => c.date <= to),
              );
            return {
              "Bank account": account.name,
              "Opening balance": amount(s.opening),
              "Money in": amount(s.in),
              "Money out": amount(s.out),
              Transfers: amount(s.transferred),
              "Closing balance": amount(s.closing),
              "Bank showed": amount(check?.balance),
              On: check?.date ?? "",
              Unexplained: check
                ? amount(
                    check.balance -
                      account.openingBalance -
                      accountTransactions(account, entries, check.date).reduce(
                        (sum, e) => sum + e.amount,
                        0,
                      ),
                  )
                : "Not checked",
            };
          }),
      ),
    },
    {
      name: "directors-loan.csv",
      content: csv(
        ["Date", "Description", "Amount", "Balance after"],
        loanRows,
      ),
    },
    {
      name: "prepaid-revenue.csv",
      content: csv(
        ["Customer", "Paid from", "Paid until", "Paid", "Still owed", "Basis"],
        prepaid.owed.map((o) => ({
          Customer: o.plan.customer,
          "Paid from": o.term.from,
          "Paid until": o.term.to,
          Paid: amount(o.term.amount),
          "Still owed": amount(o.amount),
          Basis:
            o.plan.source === "stripe"
              ? "Paid Stripe invoice"
              : "Entered by hand, assumes the renewal was paid",
        })),
      ),
    },
    {
      name: "vat.csv",
      content: csv(
        ["Side", "Date", "Description", "Reference", "Net", "VAT", "Total"],
        [
          ...vatRows("Sales", vat.sales),
          ...vatRows("Purchases", vat.purchases),
        ],
      ),
    },
    {
      name: "README.txt",
      content: [
        `${company!.name}, ${from} to ${to}. Amounts in ${currency}.`,
        "",
        "ledger.csv: every transaction in the period. “Counts as” is business, personal, transfer or unclear.",
        "balances.csv: opening and closing balance of each bank account, and the last balance the bank showed in or before the period.",
        `directors-loan.csv: personal spending and money put in. Positive balances are owed to the director. ${company!.directorLoanOpening === null ? "The starting balance is not known." : ""}`,
        `prepaid-revenue.csv: service still owed on ${to} for plans paid ahead.`,
        `vat.csv: VAT recorded on sales and purchases, by invoice date. ${vat.unknown.length} business costs have no VAT recorded and are not in this file.`,
        `receipts: ${receipts.size} files attached to transactions in the period.`,
        "",
        "Prepared from Evora’s records. It has not been reviewed by an accountant.",
        "",
      ].join("\n"),
    },
  ];
}
