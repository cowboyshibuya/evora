import type { ImportPreset } from "./import";
import type { SpendingRules } from "./spending";
import type { CloseSnapshot, LockedChange } from "./close";
import type { DeadlineStatus } from "./deadlines";

export type Kind =
  "transaction" | "invoice" | "event" | "note" | "contact" | "document";
export type Role = "owner" | "admin" | "member" | "viewer";
export interface Company {
  id: string;
  logoKey: string;
  name: string;
  industry: string;
  currency: string;
  country: string;
  email: string;
  address: string;
  taxId: string;
  fiscalMonth: number;
  /** Null until the founder enters it: unknown is not zero. */
  directorLoanOpening: number | null;
  directorLoanDate: string | null;
  /** Tax already owed out of the cash. Null until the founder enters it. */
  taxReserve: number | null;
  taxReserveDate: string | null;
  spendingRules: SpendingRules | null;
  role: Role;
}
export interface Entry {
  id: string;
  companyId: string;
  kind: Kind;
  title: string;
  date: string;
  amount: number;
  category: string;
  status: string;
  data: Record<string, unknown>;
  accountId: string | null;
  scope: Scope;
  importKey: string | null;
  createdAt: string;
  updatedAt: string;
}
/** What a transaction counts as. Personal covers owner spending and contributions. */
export type Scope = "business" | "personal" | "transfer" | "unclear";
export interface BankAccount {
  id: string;
  name: string;
  /** Balance at the start of openingDate, in the company currency. */
  openingBalance: number;
  openingDate: string;
}
/** What the bank showed on a date. Checks are added, never changed. */
export interface BalanceCheck {
  id: string;
  accountId: string;
  date: string;
  balance: number;
  createdAt: string;
}
export interface TransactionRule {
  id: string;
  match: string;
  supplier: string;
  scope: Scope;
  category: string;
}
export type Frequency = "weekly" | "monthly" | "quarterly" | "yearly";
export type Importance = "essential" | "useful" | "optional";
/** Money that repeats, in or out. */
export interface RecurringBill {
  id: string;
  match: string;
  supplier: string;
  /** Positive minor units in the company currency. */
  amount: number;
  frequency: Frequency;
  nextDate: string;
  anchorDay: number;
  importance: Importance;
  scope: Scope;
  /** Set when the supplier bills in another currency, so the amount can move. */
  foreignCurrency: string;
  status: "confirmed" | "dismissed" | "cancelled";
  /** Money out is a bill. Money in is repeating income. */
  direction: "in" | "out";
  /** The last date it can fall on. Null when it has no known end. */
  endDate: string | null;
  project: string;
}
/** Asks for a transaction to start, change or stop repeating. */
export interface RepeatRequest {
  /** The repeating item it already belongs to. */
  id: string | null;
  frequency: Frequency | "none";
  endDate: string | null;
}
export type Certainty = "certain" | "expected" | "possible";
export interface PlannedItem {
  id: string;
  type: "payout" | "refund" | "other";
  title: string;
  /** Signed minor units: negative is money out. */
  amount: number;
  date: string;
  certainty: Certainty;
  project: string;
}
export interface PlanPrice {
  from: string;
  /** Before tax, for one billing period. */
  amount: number;
  months: number;
}
/** A period the customer paid for in advance; `to` is the day it ends. */
export interface PlanTerm {
  from: string;
  to: string;
  amount: number;
}
/** What a customer pays regularly, typed in or read from Stripe. */
export interface Plan {
  id: string;
  source: "manual" | "stripe";
  externalId: string | null;
  customer: string;
  customerRef: string;
  currency: string;
  startDate: string;
  /** First day without the plan. */
  endDate: string | null;
  /** The last payment failed and is being retried. */
  late: boolean;
  prices: PlanPrice[];
  terms: PlanTerm[];
}
export interface Payout {
  id: string;
  externalId: string;
  amount: number;
  currency: string;
  arrivalDate: string;
  status: string;
  /** Null when Stripe could not say what the payout contains. */
  gross: number | null;
  fees: number | null;
  refunds: number | null;
  other: number | null;
}
export interface StripeConnection {
  hint: string;
  live: boolean;
  lastSyncedAt: string | null;
  lastError: string;
  /** Customers whose plans could not be turned into a monthly amount. */
  skipped: string[];
}
export interface MonthLock {
  id: string;
  month: string;
  /** The figures on the day it was locked. */
  snapshot: CloseSnapshot;
  userName: string;
  lockedAt: string;
}
export interface LoggedChange extends LockedChange {
  id: string;
  userName: string;
  changedAt: string;
}
export interface Deadline {
  id: string;
  title: string;
  date: string;
  status: DeadlineStatus;
  note: string;
  /** The document that proves it was filed. */
  documentId: string | null;
}
export interface ApiToken {
  id: string;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
}
export interface OriginalPayment {
  currency?: string;
  amount?: number;
  /** Kept as the bank wrote it; never used for arithmetic. */
  rate?: string;
  fee?: number;
}
export interface Workspace {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    isAnonymous?: boolean;
  };
  companies: Company[];
  company: Company | null;
  entries: Entry[];
  accounts: BankAccount[];
  checks: BalanceCheck[];
  rules: TransactionRule[];
  bills: RecurringBill[];
  planned: PlannedItem[];
  presets: ImportPreset[];
  plans: Plan[];
  payouts: Payout[];
  stripe: StripeConnection | null;
  locks: MonthLock[];
  changes: LoggedChange[];
  deadlines: Deadline[];
  tokens: ApiToken[];
  members: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role: Role;
  }[];
}
/** What finance calculations need. The people in the company are left out. */
export type FinanceWorkspace = Omit<
  Workspace,
  "user" | "companies" | "members"
>;
export type EntryInput = Omit<
  Entry,
  | "id"
  | "companyId"
  | "createdAt"
  | "updatedAt"
  | "accountId"
  | "scope"
  | "importKey"
> &
  Partial<Pick<Entry, "accountId" | "scope">> & { repeat?: RepeatRequest };
export type Page =
  | "overview"
  | "transactions"
  | "invoices"
  | "cash"
  | "bills"
  | "upcoming"
  | "revenue"
  | "spending"
  | "close"
  | "deadlines"
  | "calendar"
  | "documents"
  | "notes"
  | "contacts"
  | "reports"
  | "settings";
export interface InvoiceLine {
  description: string;
  quantity: number;
  unitPrice: number;
}
