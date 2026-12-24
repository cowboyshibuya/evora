import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, parseISO } from "date-fns";
import { minorDigits } from "./money";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export const today = () => format(new Date(), "yyyy-MM-dd");
export const money = (minor: number, currency = "EUR") => {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    // Adding zero turns -0 into 0, so nothing is shown as "-€0.00".
  }).format(minor / 10 ** digits + 0);
};
export const shortDate = (date: string, pattern = "dd MMM yyyy") =>
  date ? format(parseISO(date), pattern) : "—";
export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
export const readableSize = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1048576
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1048576).toFixed(1)} MB`;
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
