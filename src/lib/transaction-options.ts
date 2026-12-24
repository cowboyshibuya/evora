import type { Frequency, Scope } from "./types";

export const TRANSACTION_CATEGORIES = [
  "Client work",
  "Sales",
  "Software",
  "Office",
  "Payroll",
  "Training",
  "Travel",
  "Equipment",
  "Professional services",
  "Tax",
  "Bank fees",
  "Other",
  "Uncategorised",
] as const;
export const PAYMENT_METHODS = [
  "Bank transfer",
  "Card",
  "Cash",
  "Other",
] as const;
export const SCOPES = [
  "business",
  "personal",
  "transfer",
  "unclear",
] as const satisfies readonly Scope[];
export const SCOPE_OPTIONS: { value: Scope; label: string }[] = [
  { value: "business", label: "Business" },
  { value: "personal", label: "Personal" },
  { value: "transfer", label: "Transfer between own accounts" },
  { value: "unclear", label: "Unclear" },
];
export const FREQUENCIES = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
export const FREQUENCY_NOUNS: Record<Frequency, string> = {
  weekly: "week",
  monthly: "month",
  quarterly: "3 months",
  yearly: "year",
};
export const IMPORTANCE = ["essential", "useful", "optional"] as const;
export const CERTAINTIES = ["certain", "expected", "possible"] as const;
