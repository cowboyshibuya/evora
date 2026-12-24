import { addDays, addMonths, format, parseISO } from "date-fns";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
export const DEADLINE_STATUSES = ["to confirm", "confirmed", "filed"] as const;
export type DeadlineStatus = (typeof DEADLINE_STATUSES)[number];
export const CONFIRM_NOTE = "Confirm with your accountant";

/** The first date a rule gives on or after today. */
const upcoming = (today: string, date: (year: number) => string) => {
  const year = Number(today.slice(0, 4));
  return [year - 1, year, year + 1, year + 2]
    .map(date)
    .find((d) => d >= today)!;
};

export interface DeadlineTemplate {
  title: string;
  /** Empty when the founder has to supply it. */
  date: string;
  note: string;
}

/**
 * Starting points for an Irish limited company. The dates follow the usual
 * rules and can be wrong for this one, so each starts as "to confirm".
 */
export function irishTemplates(
  today: string,
  /** First month of the financial year, 1 to 12. */
  fiscalMonth: number,
  /** Annual return date from the companies register, if known. */
  returnDate = "",
): DeadlineTemplate[] {
  const corporation = upcoming(today, (year) => {
    // The 23rd of the ninth month after the financial year ends.
    const nextYear = new Date(year, fiscalMonth - 1, 1);
    return iso(addDays(addMonths(nextYear, 8), 22));
  });
  const vat = Array.from({ length: 4 }, (_, i) => {
    const month = Number(today.slice(5, 7)) + i;
    return new Date(Number(today.slice(0, 4)), month - 1, 23);
  })
    // Two-month periods end in February, April and so on.
    .filter((d) => d.getMonth() % 2 === 0)
    .map(iso)
    .find((d) => d >= today)!;
  return [
    {
      title: "Annual return (B1)",
      date: returnDate
        ? upcoming(today, (year) =>
            iso(addDays(parseISO(`${year}${returnDate.slice(4)}`), 56)),
          )
        : "",
      note: `${CONFIRM_NOTE}. Usually due within 56 days of the annual return date shown on the companies register (CRO).`,
    },
    {
      title: "Corporation tax return (CT1)",
      date: corporation,
      note: `${CONFIRM_NOTE}. Usually due by the 23rd of the ninth month after the financial year ends, when filed online. Tax itself can be due earlier.`,
    },
    {
      title: "VAT return (VAT3)",
      date: vat,
      note: `${CONFIRM_NOTE}. Usually due by the 23rd after each two-month period, when filed online. Your period may differ, and it applies only if the company is registered for VAT.`,
    },
  ];
}
