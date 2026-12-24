import { t, useI18n } from "@/lib/i18n/react";
import { SummaryStrip } from "./summary-strip";
import { SearchInput } from "./ui/search-input";
import { DataTable, TableToolbar, TableFooter } from "./ui/data-table";
import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Plus,
  Wallet,
  Upload,
} from "lucide-react";
import type { Entry, OriginalPayment } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { money, shortDate } from "@/lib/utils";
import { summarize } from "@/lib/finance";
import { useCash } from "@/hooks/use-cash";
import { Button } from "./ui/button";
import { Select } from "./ui/select";
import { Tabs } from "./ui/tabs";
import { Empty, PageHeader, RecordMenu, TransactionIcon } from "./common";
import { PeriodPicker, usePeriod } from "./period-picker";
import { ImportDialog } from "./import-dialog";
import { ClassifyPanel, RulesPanel } from "./classify-panel";
import { sumOf } from "@/lib/cash-view";
import { SCOPE_OPTIONS, methodLabel } from "@/lib/transaction-options";

export function Transactions() {
  useI18n();
  const {
      workspace,
      createEntry,
      openEntry,
      deleteEntry,
      exportData,
      canEdit,
    } = useWorkspace(),
    { period, setPeriod } = usePeriod();
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState("all"),
    [scope, setScope] = useState("all"),
    [category, setCategory] = useState("all"),
    [page, setPage] = useState(1),
    [importing, setImporting] = useState(false);
  const transactions = workspace.entries.filter(
      (e) => e.kind === "transaction",
    ),
    categories = [...new Set(transactions.map((e) => e.category))].sort(),
    summary = summarize(workspace.entries, period.from, period.to);
  const { bills, income } = useCash(),
    repeats = new Map(
      [...bills, ...income].flatMap(({ bill, charges }) =>
        charges.map((e) => [e.id, bill.frequency] as const),
      ),
    );
  const filtered = transactions
    .filter(
      (e) =>
        (!period.from || e.date >= period.from) &&
        (!period.to || e.date <= period.to) &&
        (tab === "all" ||
          (tab === "repeating"
            ? repeats.has(e.id)
            : tab === "income"
              ? e.amount > 0
              : e.amount < 0)) &&
        (scope === "all" || e.scope === scope) &&
        (category === "all" || e.category === category) &&
        `${e.title} ${e.category} ${t(e.category)} ${e.data.counterparty || ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const pages = Math.max(1, Math.ceil(filtered.length / 12)),
    currentPage = Math.min(page, pages),
    visible = filtered.slice((currentPage - 1) * 12, currentPage * 12);
  return (
    <>
      <PageHeader
        title={t("Transactions")}
        actions={
          <>
            <Button
              variant="outline"
              disabled={!canEdit}
              onClick={() => setImporting(true)}
            >
              <Upload size={15} />
              {t("Import CSV")}
            </Button>
            <Button
              variant="outline"
              onClick={() => exportData("transaction", period.from, period.to)}
            >
              <Download size={15} />
              {t("Export")}
            </Button>
            <Button
              disabled={!canEdit}
              onClick={() => createEntry("transaction")}
            >
              <Plus size={16} />
              {t("Add transaction")}
            </Button>
          </>
        }
      />
      <SummaryStrip
        currency={workspace.company?.currency}
        items={[
          {
            label: t("Business income"),
            amount: summary.income,
            explanation: sumOf(
              t("Business income"),
              t("The sum of business transactions with money coming in."),
              summary.business.moneyIn,
            ),
            icon: ArrowDownLeft,
            tone: "income",
          },
          {
            label: t("Business costs"),
            amount: summary.expenses,
            icon: ArrowUpRight,
            explanation: sumOf(
              t("Business costs"),
              t("The sum of business transactions with money going out."),
              summary.business.moneyOut,
            ),
          },
          {
            label: t("Business net"),
            amount: summary.net,
            icon: Wallet,
            explanation: sumOf(
              t("Business net"),
              t(
                "Business income − business costs. Personal, transfer and unclear transactions are left out.",
              ),
              summary.business.entries,
              [
                { label: t("Business income"), amount: summary.income },
                { label: t("Business costs"), amount: -summary.expenses },
              ],
            ),
          },
        ]}
      />
      <ClassifyPanel />
      <section className="panel full-table-panel">
        <div className="table-top">
          <Tabs
            label={t("Transaction direction")}
            value={tab}
            onValueChange={setTab}
            items={[
              {
                value: "all",
                label: t("All transactions"),
                count: transactions.length,
              },
              { value: "income", label: t("Income") },
              { value: "expense", label: t("Expenses") },
              { value: "repeating", label: t("Repeating") },
            ]}
          />
        </div>
        <TableToolbar>
          <SearchInput
            label={t("Search transactions")}
            value={query}
            onValueChange={setQuery}
            placeholder={t("Search transactions…")}
          />
          <div className="filter-controls">
            <Select
              value={scope}
              onValueChange={setScope}
              label={t("Filter by what it counts as")}
              options={[
                { value: "all", label: t("Business and personal") },
                ...SCOPE_OPTIONS,
              ]}
            />
            <Select
              value={category}
              onValueChange={setCategory}
              label={t("Filter by category")}
              options={[
                { value: "all", label: t("All categories") },
                ...categories,
              ]}
            />
            <PeriodPicker period={period} onChange={setPeriod} />
          </div>
        </TableToolbar>
        <DataTable
          id="filter-results"
          role="tabpanel"
          aria-label={t("Transactions")}
          rows={visible}
          rowKey={(entry) => entry.id}
          columns={[
            {
              id: "description",
              header: t("Description"),
              cell: (entry) => (
                <button
                  className="client-cell"
                  onClick={() => openEntry(entry)}
                >
                  <TransactionIcon entry={entry} />
                  <span>
                    <strong>{entry.title}</strong>
                    <small>
                      {[
                        entry.data.counterparty || t("Manual transaction"),
                        repeats.has(entry.id) &&
                          t(`Repeats ${repeats.get(entry.id)}`),
                        entry.data.project &&
                          t("Project: {project}", {
                            project: entry.data.project,
                          }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                </button>
              ),
            },
            {
              id: "category",
              header: t("Category"),
              cell: (entry) => (
                <span className="cell-stack">
                  <span className="category-badge">{t(entry.category)}</span>
                  {entry.scope !== "business" && (
                    <small>
                      {t(
                        SCOPE_OPTIONS.find((o) => o.value === entry.scope)!
                          .label,
                      )}
                    </small>
                  )}
                </span>
              ),
            },
            {
              id: "date",
              header: t("Date"),
              cell: (entry) => shortDate(entry.date),
            },
            {
              id: "method",
              header: t("Method"),
              cell: (entry) => t(methodLabel(String(entry.data.method || "—"))),
              cellClassName: "muted",
            },
            {
              id: "amount",
              header: t("Amount"),
              cell: (entry) => (
                <>
                  {entry.amount > 0 ? "+" : "−"}
                  {money(Math.abs(entry.amount), workspace.company?.currency)}
                  <OriginalAmount entry={entry} />
                </>
              ),
              align: "right",
              cellClassName: (entry) =>
                `right amount ${entry.amount > 0 ? "income" : ""}`,
            },
            {
              id: "actions",
              header: null,
              cell: (entry) =>
                canEdit &&
                !entry.data.invoiceId && (
                  <RecordMenu
                    onEdit={() => openEntry(entry)}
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
                ? t("No transactions for “{query}”", { query })
                : t("No transactions")
            }
            description={t("Add a transaction or choose a different period.")}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setTab("all");
                  setCategory("all");
                  setScope("all");
                  setPeriod({ label: "All time", from: "", to: "" });
                }}
              >
                {t("Clear filters")}
              </Button>
            }
          />
        )}
        <TableFooter
          actions={
            <div>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                {t("Previous")}
              </Button>
              <span>
                {currentPage} / {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === pages}
                onClick={() => setPage(currentPage + 1)}
              >
                {t("Next")}
              </Button>
            </div>
          }
        >
          {t("{range} of {count} transactions", {
            range: filtered.length
              ? `${(currentPage - 1) * 12 + 1}–${Math.min(currentPage * 12, filtered.length)}`
              : "0",
            count: filtered.length,
          })}
        </TableFooter>
      </section>
      <RulesPanel />
      <p className="page-note">
        {t(
          "Amounts are recorded in {currency}. Invoice payments are added to your income automatically.",
          { currency: workspace.company?.currency },
        )}
      </p>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

/** What the supplier charged, when it was not the company's currency. */
function OriginalAmount({ entry }: { entry: Entry }) {
  const original = entry.data.original as OriginalPayment | undefined;
  if (!original?.currency || !original.amount) return null;
  return (
    <small className="original-amount">
      {money(Math.abs(original.amount), original.currency)}
    </small>
  );
}
