import { t, useI18n } from "@/lib/i18n/react";
import { invoiceFinancialColumns } from "./invoice-columns";
import { SummaryStrip } from "./summary-strip";
import { SearchInput } from "./ui/search-input";
import { DataTable, TableToolbar, TableFooter } from "./ui/data-table";
import { useState } from "react";
import { Download, Plus } from "lucide-react";
import { sumOf } from "@/lib/cash-view";
import type { Entry } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { shortDate } from "@/lib/utils";
import { Button } from "./ui/button";
import { Select } from "./ui/select";
import { Tabs } from "./ui/tabs";
import { Avatar, Empty, PageHeader, RecordMenu } from "./common";
import { invoiceStatus, isOutstandingInvoice } from "@/lib/invoices";

export function Invoices() {
  useI18n();
  const {
      workspace,
      createEntry,
      openEntry,
      editEntry,
      deleteEntry,
      exportData,
      canEdit,
    } = useWorkspace(),
    [tab, setTab] = useState("all"),
    [query, setQuery] = useState(""),
    [direction, setDirection] = useState("receivable");
  const invoices = workspace.entries.filter(
      (e) =>
        e.kind === "invoice" &&
        (e.data.direction || "receivable") === direction,
    ),
    filtered = invoices
      .filter(
        (e) =>
          (tab === "all" || invoiceStatus(e) === tab) &&
          `${e.title} ${e.data.client} ${e.data.number}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  const summary = (
    label: string,
    include: (entry: Entry) => boolean,
    tone?: "income" | "danger",
  ) => {
    const included = invoices.filter(include);
    return {
      label,
      tone,
      amount: included.reduce((s, e) => s + e.amount, 0),
      explanation: sumOf(
        label,
        t("The sum of these invoices, including VAT."),
        included,
      ),
    };
  };
  return (
    <>
      <PageHeader
        title={t("Invoices")}
        actions={
          <>
            <Button variant="outline" onClick={() => exportData("invoice")}>
              <Download size={15} />
              {t("Export")}
            </Button>
            <Button
              disabled={!canEdit}
              onClick={() =>
                createEntry("invoice", {
                  category:
                    direction === "payable"
                      ? "Professional services"
                      : "Services",
                  data: { direction },
                })
              }
            >
              <Plus size={16} />
              {direction === "payable"
                ? t("Add supplier bill")
                : t("Create invoice")}
            </Button>
          </>
        }
      />
      <SummaryStrip
        columns="four"
        currency={workspace.company?.currency}
        items={[
          summary(
            direction === "payable" ? t("Total bills") : t("Total invoiced"),
            (e) => e.status !== "draft",
          ),
          summary(t("Awaiting payment"), isOutstandingInvoice),
          summary("Overdue", (e) => invoiceStatus(e) === "overdue", "danger"),
          summary(
            direction === "payable" ? t("Paid to suppliers") : t("Paid"),
            (e) => e.status === "paid",
            "income",
          ),
        ]}
      />
      <section className="panel full-table-panel">
        <div className="table-top">
          <Tabs
            value={tab}
            onValueChange={setTab}
            label={t("Invoice status")}
            items={["all", "draft", "sent", "overdue", "paid"].map(
              (status) => ({
                value: status,
                label:
                  status === "all"
                    ? t("All invoices")
                    : status === "sent"
                      ? t("Awaiting payment")
                      : status[0].toUpperCase() + status.slice(1),
                count: invoices.filter(
                  (e) => status === "all" || invoiceStatus(e) === status,
                ).length,
              }),
            )}
          />
        </div>
        <TableToolbar>
          <SearchInput
            label={t("Search invoices")}
            placeholder={t("Search by client or invoice number…")}
            value={query}
            onValueChange={setQuery}
          />
          <Select
            label={t("Invoice direction")}
            value={direction}
            onValueChange={setDirection}
            options={[
              { value: "receivable", label: t("Sales invoices") },
              { value: "payable", label: t("Supplier bills") },
            ]}
          />
        </TableToolbar>
        <DataTable
          id="filter-results"
          role="tabpanel"
          aria-label={t("Invoices")}
          rows={filtered}
          rowKey={(entry) => entry.id}
          columns={[
            {
              id: "invoice",
              header: t("Invoice"),
              cell: (entry) => (
                <button
                  className="invoice-number"
                  onClick={() => openEntry(entry)}
                >
                  <strong>{String(entry.data.number)}</strong>
                  <small>{entry.title}</small>
                </button>
              ),
            },
            {
              id: "party",
              header: direction === "payable" ? t("Supplier") : t("Client"),
              cell: (entry) => (
                <span className="client-inline">
                  <Avatar name={String(entry.data.client)} tone="party" />
                  {String(entry.data.client)}
                </span>
              ),
            },
            {
              id: "issued",
              header: t("Issued"),
              cell: (entry) =>
                shortDate(
                  String(entry.data.issuedDate || entry.date),
                  "dd MMM yyyy",
                ),
            },
            ...invoiceFinancialColumns(workspace.company?.currency),
            {
              id: "actions",
              header: null,
              cell: (entry) =>
                canEdit &&
                entry.status !== "paid" && (
                  <RecordMenu
                    onEdit={() => editEntry(entry)}
                    onDelete={() => deleteEntry(entry)}
                  />
                ),
            },
          ]}
        />
        {!filtered.length && (
          <Empty
            title={
              query
                ? t("No invoices for “{value0}”", { value0: query })
                : t(
                    tab === "payable"
                      ? "No supplier invoices yet"
                      : "No invoices yet",
                  )
            }
            description={t(
              "Your next client project starts with a clear invoice.",
            )}
            action={
              <Button
                variant="outline"
                disabled={!canEdit}
                onClick={() => createEntry("invoice")}
              >
                <Plus size={15} />
                {t("Create an invoice")}
              </Button>
            }
          />
        )}
        <TableFooter actions={<span>{t("All amounts include VAT")}</span>}>
          {filtered.length} {t("invoices")}
        </TableFooter>
      </section>
    </>
  );
}
