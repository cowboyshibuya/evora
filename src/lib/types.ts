import type { ImportPreset } from "./import";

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
}
export interface OriginalPayment {
  currency?: string;
  amount?: number;
  /** Kept as the bank wrote it; never used for arithmetic. */
  rate?: string;
  fee?: number;
}
export interface Workspace {
  user: { id: string; name: string; email: string; isAnonymous?: boolean };
  companies: Company[];
  company: Company | null;
  entries: Entry[];
  accounts: BankAccount[];
  checks: BalanceCheck[];
  rules: TransactionRule[];
  bills: RecurringBill[];
  planned: PlannedItem[];
  presets: ImportPreset[];
  members: { id: string; name: string; email: string; role: Role }[];
}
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
  Partial<Pick<Entry, "accountId" | "scope">>;
export type Page =
  | "overview"
  | "transactions"
  | "invoices"
  | "cash"
  | "bills"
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
