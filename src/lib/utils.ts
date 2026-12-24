import { clientLocale, dateLocale, intlLocale, type Locale } from "./i18n";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export const today = () => format(new Date(), "yyyy-MM-dd");
export const money = (
  cents: number,
  currency = "EUR",
  locale: Locale = clientLocale(),
) =>
  new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
export const shortDate = (
  date: string,
  pattern = "dd MMM yyyy",
  locale: Locale = clientLocale(),
) =>
  date ? format(parseISO(date), pattern, { locale: dateLocale(locale) }) : "—";
export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
export const readableSize = (
  bytes: number,
  locale: Locale = clientLocale(),
) => {
  const unit =
    bytes < 1024 ? "byte" : bytes < 1048576 ? "kilobyte" : "megabyte";
  const value =
    bytes < 1024 ? bytes : bytes < 1048576 ? bytes / 1024 : bytes / 1048576;
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: bytes < 1024 ? 0 : 1,
  }).format(value);
};
