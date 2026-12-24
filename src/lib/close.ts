import { plural, t } from "./i18n";
import { addDays, endOfMonth, format, parseISO } from "date-fns";
import type { BalanceCheck, Entry, FinanceWorkspace } from "./types";
import { cashStatement, expectedBalance } from "./cash";
import { summarize } from "./finance";
import { billStatus, detectRecurring } from "./recurring";
import { brokenRules, type RuleContext } from "./spending";
import { money, shortDate } from "./utils";

export const monthRange = (month: string) => ({
  from: `${month}-01`,
  to: format(endOfMonth(parseISO(`${month}-01`)), "yyyy-MM-dd"),
});

/** A cost with no receipt attached and no note that none is needed. */
export function withoutReceipt(entries: Entry[], from: string, to: string) {
  const documents = new Set(
    entries.filter((e) => e.kind === "document").map((e) => e.id),
  );
  return entries.filter(
    (e) =>
      e.kind === "transaction" &&
      e.scope === "business" &&
      e.amount < 0 &&
      e.date >= from &&
      e.date <= to &&
      // The invoice is the evidence for its own payment.
      !e.data.invoiceId &&
      e.data.noReceipt !== true &&
      !documents.has(String(e.data.receiptId)),
  );
}

export interface CloseStep {
  id: "balance" | "classify" | "receipts" | "bills";
  title: string;
  done: boolean;
  /** What was found, one line each. */
  notes: string[];
  entries: Entry[];
}

/** The first balance the bank showed on or after a day. */
const checkFrom = (checks: BalanceCheck[], accountId: string, day: string) =>
  checks
    .filter((c) => c.accountId === accountId && c.date >= day)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || b.createdAt.localeCompare(a.createdAt),
    )[0];

/** Everything to settle before a month is locked, from the records alone. */
export function monthClose(
  workspace: FinanceWorkspace,
  month: string,
  ruleContext: RuleContext,
) {
  const { from, to } = monthRange(month),
    { accounts, checks, entries, bills, company } = workspace,
    currency = company?.currency,
    open = accounts.filter((a) => a.openingDate <= to);
  const balances = open.map((account) => {
    const check = checkFrom(checks, account.id, to);
    return {
      account,
      check,
      expected: expectedBalance(account, entries, to),
      difference: check
        ? check.balance - expectedBalance(account, entries, check.date)
        : null,
    };
  });
  const unclear = entries.filter(
      (e) =>
        e.kind === "transaction" &&
        e.scope === "unclear" &&
        e.date >= from &&
        e.date <= to,
    ),
    receipts = withoutReceipt(entries, from, to);
  const billNotes = [
    ...bills
      .filter((b) => b.status === "confirmed")
      .flatMap((bill) => {
        const { missed, increase } = billStatus(bill, bills, entries, to, to);
        return [
          ...(missed && missed >= from
            ? [
                t(
                  bill.direction === "in"
                    ? "{supplier}: no payment found for {date}."
                    : "{supplier}: no charge found for {date}.",
                  { supplier: bill.supplier, date: shortDate(missed) },
                ),
              ]
            : []),
          ...(increase && increase.date >= from && increase.date <= to
            ? [
                t("{supplier}: went from {amount} to {amount2} on {date}.", {
                  supplier: bill.supplier,
                  amount: money(increase.from, increase.currency || currency),
                  amount2: money(increase.to, increase.currency || currency),
                  date: shortDate(increase.date),
                }),
              ]
            : []),
        ];
      }),
    ...detectRecurring(
      entries.filter((e) => e.date <= to),
      bills,
      to,
    ).map((p) =>
      t(
        p.direction === "in"
          ? "{supplier}: {amount} {frequency} is not confirmed as repeating income."
          : "{supplier}: {amount} {frequency} is not confirmed as a bill.",
        {
          supplier: p.supplier,
          amount: money(p.amount, currency),
          frequency: t(p.frequency),
        },
      ),
    ),
  ];
  const steps: CloseStep[] = [
    {
      id: "balance",
      title: t("Confirm the balance"),
      done: balances.length > 0 && balances.every((b) => b.difference === 0),
      notes: balances.length
        ? balances.map(({ account, check, difference }) =>
            !check
              ? t("{name}: record what the bank showed on {date} or later.", {
                  name: account.name,
                  date: shortDate(to),
                })
              : difference
                ? t("{name}: {amount} is unexplained on {date}.", {
                    name: account.name,
                    amount: money(Math.abs(difference), currency),
                    date: shortDate(check.date),
                  })
                : t("{name}: the bank’s figure on {date} matches.", {
                    name: account.name,
                    date: shortDate(check.date),
                  }),
          )
        : [t("Add a bank account first.")],
      entries: [],
    },
    {
      id: "classify",
      title: t("Classify what is left"),
      done: !unclear.length,
      notes: [
        unclear.length
          ? plural(
              unclear.length,
              "{count} transaction is unclear.",
              "{count} transactions are unclear.",
            )
          : t("Every transaction is classified."),
      ],
      entries: unclear,
    },
    {
      id: "receipts",
      title: t("Attach receipts"),
      done: !receipts.length,
      notes: [
        receipts.length
          ? plural(
              receipts.length,
              "{count} business cost has no receipt.",
              "{count} business costs have no receipt.",
            )
          : t(
              "Every business cost has a receipt, or a note that none is needed.",
            ),
      ],
      entries: receipts,
    },
    {
      id: "bills",
      title: t("Review subscriptions"),
      done: !billNotes.length,
      notes: billNotes.length
        ? billNotes
        : [t("No price change, missed charge or new subscription found.")],
      entries: [],
    },
  ];
  const { income, expenses } = summarize(entries, from, to),
    cash = cashStatement(open, entries, from, to);
  return {
    month,
    from,
    to,
    steps,
    balances,
    broken: brokenRules(ruleContext, from, to),
    income,
    expenses,
    opening: cash?.opening ?? null,
    closing: cash?.closing ?? null,
  };
}
export type MonthClose = ReturnType<typeof monthClose>;

/** What is kept when a month is locked, so later changes can be compared. */
export interface CloseSnapshot {
  opening: number | null;
  closing: number | null;
  income: number;
  expenses: number;
  /** Steps that were still open when the founder locked the month. */
  open: string[];
  brokenRules: { rule: string; title: string; date: string; amount: number }[];
}
export const closeSnapshot = (close: MonthClose): CloseSnapshot => ({
  opening: close.opening,
  closing: close.closing,
  income: close.income,
  expenses: close.expenses,
  open: close.steps
    .filter((s) => !s.done)
    .map((s) => `${s.title}: ${s.notes.join(" ")}`),
  brokenRules: close.broken.map((b) => ({
    rule: b.rule,
    title: b.entry.title,
    date: b.entry.date,
    amount: b.entry.amount,
  })),
});

/** The last full month, which is the one to close. */
export const monthToClose = (today: string) =>
  format(addDays(parseISO(`${today.slice(0, 7)}-01`), -1), "yyyy-MM");

/** A change to a record that a locked month depends on. */
export interface LockedRecord {
  id: string;
  title: string;
  date: string;
  /** Only what a change log needs to compare. */
  values: Record<string, unknown>;
}
export interface LockedChange {
  recordId: string;
  month: string;
  title: string;
  action: "added" | "changed" | "deleted";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Compares records before and after a request, for locked months only. */
export function lockedChanges(
  before: LockedRecord[],
  after: LockedRecord[],
  months: string[],
): LockedChange[] {
  const locked = (r?: LockedRecord) =>
    r && months.includes(r.date.slice(0, 7)) ? r.date.slice(0, 7) : null;
  const old = new Map(before.map((r) => [r.id, r])),
    now = new Map(after.map((r) => [r.id, r]));
  return [...new Set([...old.keys(), ...now.keys()])].flatMap((id) => {
    const a = old.get(id),
      b = now.get(id),
      // A record moved out of a locked month still changes that month.
      month = locked(a) ?? locked(b);
    if (!month) return [];
    const values = (r?: LockedRecord) =>
      r ? { title: r.title, date: r.date, ...r.values } : null;
    const left = values(a),
      right = values(b);
    if (JSON.stringify(left) === JSON.stringify(right)) return [];
    return [
      {
        recordId: id,
        month,
        title: (b ?? a)!.title,
        action: !a ? "added" : !b ? "deleted" : "changed",
        before: left,
        after: right,
      } satisfies LockedChange,
    ];
  });
}
