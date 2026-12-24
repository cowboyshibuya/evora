import { t } from "@/lib/i18n/react";
import { invoiceStatus } from "@/lib/invoices";
import type { Entry } from "@/lib/types";
import { money, shortDate } from "@/lib/utils";
import { Status } from "./common";
import type { DataColumn } from "./ui/data-table";

export function invoiceFinancialColumns(
  currency?: string,
): DataColumn<Entry>[] {
  return [
    {
      id: "due",
      header: t("Due date"),
      cell: (entry) => shortDate(entry.date, "dd MMM yyyy"),
    },
    {
      id: "status",
      header: t("Status"),
      cell: (entry) => <Status value={invoiceStatus(entry)} />,
    },
    {
      id: "amount",
      header: t("Amount"),
      cell: (entry) => money(entry.amount, currency),
      align: "right",
      cellClassName: "amount",
    },
  ];
}
