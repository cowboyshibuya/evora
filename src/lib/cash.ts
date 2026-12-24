import { plural, t } from "./i18n";
import { addDays, addMonths, format, parseISO, startOfMonth } from "date-fns";
import type {
  BalanceCheck,
  BankAccount,
  Entry,
  Plan,
  RecurringBill,
} from "./types";
import { prepaidRevenue } from "./revenue";
import { nextOccurrence } from "./recurring";
import { shortDate } from "./utils";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
const sum = (entries: Entry[]) => entries.reduce((s, e) => s + e.amount, 0);

/** Transactions that move this account from its opening date up to a date. */
export function accountTransactions(
  account: BankAccount,
  entries: Entry[],
  to = "9999-12-31",
) {
  return entries.filter(
    (e) =>
      e.kind === "transaction" &&
      e.accountId === account.id &&
      e.date >= account.openingDate &&
      e.date <= to,
  );
}

/** Expected balance = opening balance + transactions since. */
export function expectedBalance(
  account: BankAccount,
  entries: Entry[],
  to?: string,
) {
  return (
    account.openingBalance + sum(accountTransactions(account, entries, to))
  );
}

/**
 * Opening balance + money in − money out = closing balance for a period.
 * An account that opens inside the period starts from its opening balance.
 */
export function cashStatement(
  accounts: BankAccount[],
  entries: Entry[],
  from: string,
  to: string,
) {
  const included = accounts.filter((a) => !to || a.openingDate <= to);
  if (!included.length) return null;
  let opening = 0;
  const transactions = included.flatMap((account) => {
    const start = from > account.openingDate ? from : account.openingDate,
      movements = accountTransactions(account, entries, to || undefined);
    opening +=
      account.openingBalance + sum(movements.filter((e) => e.date < start));
    return movements.filter((e) => e.date >= start);
  });
  const transfers = transactions.filter((e) => e.scope === "transfer"),
    other = transactions.filter((e) => e.scope !== "transfer"),
    moneyIn = other.filter((e) => e.amount > 0),
    moneyOut = other.filter((e) => e.amount < 0);
  return {
    opening,
    moneyIn,
    moneyOut,
    transfers,
    in: sum(moneyIn),
    out: sum(moneyOut),
    transferred: sum(transfers),
    closing: opening + sum(transactions),
  };
}

export function latestCheck(accountId: string, checks: BalanceCheck[]) {
  return checks
    .filter((c) => c.accountId === accountId)
    .reduce<BalanceCheck | undefined>(
      (last, c) =>
        !last ||
        c.date > last.date ||
        (c.date === last.date && c.createdAt > last.createdAt)
          ? c
          : last,
      undefined,
    );
}

export interface Reconciliation {
  account: BankAccount;
  check?: BalanceCheck;
  /** Expected balance on the day of the check, or today without one. */
  expected: number;
  /** Bank minus expected. Null when the bank's figure was never recorded. */
  difference: number | null;
}

export function reconcile(
  account: BankAccount,
  entries: Entry[],
  checks: BalanceCheck[],
  today: string,
): Reconciliation {
  const check = latestCheck(account.id, checks);
  const expected = expectedBalance(account, entries, check?.date ?? today);
  return {
    account,
    check,
    expected,
    difference: check ? check.balance - expected : null,
  };
}

/** Plain-language causes, most specific first. Nothing is corrected for you. */
export function likelyCauses(
  { account, check, difference }: Reconciliation,
  entries: Entry[],
) {
  if (!check || !difference) return [];
  const causes: string[] = [];
  const unassigned = unassignedTransactions(entries).filter(
    (e) => e.date >= account.openingDate && e.date <= check.date,
  );
  if (unassigned.length)
    causes.push(
      sum(unassigned) === difference
        ? t(
            "Transactions that are not in any account add up to exactly this amount.",
          )
        : plural(
            unassigned.length,
            "Another account: {count} transaction is not in any account.",
            "Another account: {count} transactions are not in any account.",
          ),
    );
  const movements = accountTransactions(account, entries, check.date);
  const same = movements.find((e) => e.amount === -difference);
  if (same)
    causes.push(
      t(
        "“{title}” on {date} is the same amount. Check that it was not entered twice.",
        { title: same.title, date: shortDate(same.date) },
      ),
    );
  const last = movements.reduce((d, e) => (e.date > d ? e.date : d), "");
  causes.push(
    last < check.date
      ? last
        ? t("A missing import: the last transaction here is from {date}.", {
            date: shortDate(last),
          })
        : t(
            "A missing import: there is no transaction here since the opening date.",
          )
      : t("A missing import: part of the statement may not be here."),
    difference < 0
      ? t(
          "A pending payment: the bank has taken money that is not in your list yet.",
        )
      : t(
          "A pending payment: your list has a payment the bank has not taken yet, or money that has only just arrived.",
        ),
    t("A payment made later on the day you checked."),
  );
  return causes;
}

export function unassignedTransactions(entries: Entry[]) {
  return entries.filter(
    (e) => e.kind === "transaction" && !e.accountId && e.data.method !== "Cash",
  );
}

export interface CashPosition {
  /** Sum of the banks' own figures. Null until every account is confirmed. */
  confirmed: number | null;
  /** The oldest of the latest checks: the total is only as fresh as this. */
  confirmedOn: string | null;
  /** Confirmed cash plus transactions recorded after each check. */
  current: number | null;
  difference: number | null;
  accounts: Reconciliation[];
  unconfirmed: BankAccount[];
}

export function cashPosition(
  accounts: BankAccount[],
  entries: Entry[],
  checks: BalanceCheck[],
  today: string,
): CashPosition {
  const reconciled = accounts.map((a) => reconcile(a, entries, checks, today));
  const unconfirmed = reconciled.filter((r) => !r.check).map((r) => r.account);
  const known = accounts.length > 0 && !unconfirmed.length;
  return {
    accounts: reconciled,
    unconfirmed,
    confirmed: known
      ? reconciled.reduce((s, r) => s + r.check!.balance, 0)
      : null,
    confirmedOn: known ? reconciled.map((r) => r.check!.date).sort()[0] : null,
    current: known
      ? reconciled.reduce(
          (s, r) =>
            s +
            r.check!.balance +
            sum(
              accountTransactions(r.account, entries, today).filter(
                (e) => e.date > r.check!.date,
              ),
            ),
          0,
        )
      : null,
    difference: known
      ? reconciled.reduce((s, r) => s + r.difference!, 0)
      : null,
  };
}

/**
 * Money already owed to the next yearly bill: one twelfth for each month of the
 * year that has started. On the due date the whole bill is set aside.
 */
export function yearlyReserve(bill: RecurringBill, today: string) {
  if (
    bill.status !== "confirmed" ||
    bill.frequency !== "yearly" ||
    bill.direction === "in"
  )
    return 0;
  const next = nextOccurrence(bill, today);
  if (!next) return 0;
  let monthsLeft = 0;
  while (monthsLeft < 12 && iso(addMonths(parseISO(today), monthsLeft)) < next)
    monthsLeft++;
  return Math.round((bill.amount * (12 - monthsLeft)) / 12);
}

/**
 * Protected cash = service still owed on plans paid ahead + money set aside for
 * yearly bills + tax set aside. Free to spend = confirmed cash − protected cash.
 * It can be negative. Parts nobody has entered are named, not taken as zero.
 */
export function freeToSpend(
  confirmed: number | null,
  bills: RecurringBill[],
  today: string,
  plans: Plan[] = [],
  currency = "EUR",
  taxReserve: number | null = null,
) {
  const reserves = bills
    .map((bill) => ({ bill, amount: yearlyReserve(bill, today) }))
    .filter((r) => r.amount > 0);
  const reserved = reserves.reduce((s, r) => s + r.amount, 0),
    prepaid = prepaidRevenue(plans, currency, today),
    protectedCash = reserved + prepaid.amount + (taxReserve ?? 0);
  return {
    amount: confirmed === null ? null : confirmed - protectedCash,
    protected: protectedCash,
    reserved,
    reserves,
    prepaid,
    tax: taxReserve,
    missing: [
      ...(plans.length ? [] : ["service still owed on yearly plans"]),
      ...(taxReserve === null ? ["tax you owe"] : []),
    ],
  };
}

/**
 * Director's loan. Positive: the company owes the director. Negative: the
 * director owes the company. Without a starting balance only movement is known.
 */
export function directorLoan(
  entries: Entry[],
  opening: number | null,
  openingDate: string | null,
) {
  const transactions = entries.filter(
    (e) =>
      e.kind === "transaction" &&
      e.scope === "personal" &&
      (!openingDate || e.date >= openingDate),
  );
  const contributed = sum(transactions.filter((e) => e.amount > 0));
  const spent = -sum(transactions.filter((e) => e.amount < 0));
  const movement = contributed - spent;
  return {
    transactions,
    contributed,
    spent,
    movement,
    balance: opening === null ? null : opening + movement,
  };
}

/**
 * Runway in months = free cash ÷ average monthly net burn over the last three
 * complete months. Owner contributions and transfers do not reduce the burn.
 */
export function runway(entries: Entry[], free: number | null, today: string) {
  const to = iso(addDays(startOfMonth(parseISO(today)), -1));
  const from = iso(addMonths(startOfMonth(parseISO(today)), -3));
  const transactions = entries.filter((e) => e.kind === "transaction");
  const enough = transactions.some(
    (e) => e.date <= iso(addMonths(parseISO(from), 1)),
  );
  const counted = transactions.filter(
    (e) =>
      e.date >= from &&
      e.date <= to &&
      e.scope !== "transfer" &&
      !(e.scope === "personal" && e.amount > 0),
  );
  const monthlyBurn = -Math.round(sum(counted) / 3);
  const status =
    !enough || !counted.length
      ? ("unknown" as const)
      : monthlyBurn <= 0
        ? ("not-burning" as const)
        : free === null
          ? ("unknown" as const)
          : free <= 0
            ? ("none" as const)
            : ("months" as const);
  return {
    status,
    from,
    to,
    monthlyBurn,
    transactions: counted,
    months:
      status === "months" ? Math.floor((free! * 10) / monthlyBurn) / 10 : null,
  };
}
