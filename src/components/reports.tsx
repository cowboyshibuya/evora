import { t, useI18n, plural } from "@/lib/i18n/react";
import { CashFlowChart } from "./cash-flow-chart";
import { recordedInvoiceTotals } from "@/lib/invoices";
import { useState } from "react";
import { Download, FileSpreadsheet, Hourglass } from "lucide-react";
import { categoryTotals, summarize } from "@/lib/finance";
import { cashStatement } from "@/lib/cash";
import { sumOf } from "@/lib/cash-view";
import type { Entry } from "@/lib/types";
import { useCash } from "@/hooks/use-cash";
import { Figure } from "./figure";
import { money, shortDate } from "@/lib/utils";
import { vatSummary, type VatLine } from "@/lib/vat";
import { useWorkspace } from "@/lib/workspace-context";
import { Button } from "./ui/button";
import { Tabs } from "./ui/tabs";
import { PageHeader, PanelHeading } from "./common";
import { PeriodPicker, usePeriod } from "./period-picker";

export function Reports() {
  useI18n();
  const { workspace, exportData } = useWorkspace(),
    { period, setPeriod } = usePeriod(),
    [tab, setTab] = useState("profit");
  const summary = summarize(workspace.entries, period.from, period.to),
    categories = categoryTotals(workspace.entries, period.from, period.to),
    currency = workspace.company?.currency;
  const invoices = workspace.entries.filter(
    (e) =>
      e.kind === "invoice" &&
      e.data.direction !== "payable" &&
      e.status !== "draft" &&
      (!period.from || String(e.data.issuedDate || e.date) >= period.from) &&
      (!period.to || String(e.data.issuedDate || e.date) <= period.to),
  );
  const { runway, free, explain } = useCash(),
    cash = cashStatement(
      workspace.accounts,
      workspace.entries,
      period.from,
      period.to,
    ),
    outside = summary.transactions.filter((e) => !e.accountId).length;
  const line = (
    label: string,
    formula: string,
    entries: Entry[],
    amount = entries.reduce((s, e) => s + e.amount, 0),
  ) => (
    <div className="statement-row" key={label}>
      <span>{label}</span>
      <strong>
        <Figure
          amount={amount}
          currency={currency}
          explanation={sumOf(label, formula, entries)}
        />
      </strong>
    </div>
  );
  const bothSides = vatSummary(workspace.entries, period.from, period.to);
  const vatLine = (
    label: string,
    formula: string,
    lines: VatLine[],
    amount: number,
  ) => (
    <div className="statement-row">
      <span>{label}</span>
      <strong>
        <Figure
          amount={amount}
          currency={currency}
          explanation={sumOf(
            label,
            formula,
            [],
            lines.map((l) => ({
              label: l.entry.title,
              amount: l.vat,
              note: shortDate(l.date),
            })),
          )}
        />
      </strong>
    </div>
  );
  const vat = (paid: boolean) =>
    invoices
      .filter((e) => (e.status === "paid") === paid)
      .reduce((s, e) => s + recordedInvoiceTotals(e).tax, 0);
  return (
    <>
      <PageHeader
        title={t("Reports")}
        actions={
          <>
            <PeriodPicker period={period} onChange={setPeriod} />
            <Button
              onClick={() =>
                exportData(
                  tab === "vat" ? "invoice" : "transaction",
                  period.from,
                  period.to,
                )
              }
            >
              <Download size={15} />
              {t("Export report")}
            </Button>
          </>
        }
      />
      <Tabs
        label={t("Report type")}
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "profit", label: t("Income & expenses") },
          { value: "cash", label: t("Cash flow") },
          { value: "vat", label: t("VAT summary") },
        ]}
      />
      <div
        id="filter-results"
        role="tabpanel"
        aria-label={t("Reports")}
        className="reports-grid"
      >
        <section className="panel report-statement">
          <PanelHeading
            title={
              tab === "vat"
                ? t("VAT summary")
                : tab === "cash"
                  ? t("Cash flow statement")
                  : t("Income & expense statement")
            }
          />
          <div className="statement-body">
            {tab === "vat" ? (
              <>
                <div className="statement-section-title">
                  {t("Sales invoices")}
                </div>
                <div className="statement-row">
                  <span>{t("Invoices issued")}</span>
                  <strong>{invoices.length}</strong>
                </div>
                <div className="statement-row">
                  <span>{t("Total including VAT")}</span>
                  <strong>
                    {money(
                      invoices.reduce((s, e) => s + e.amount, 0),
                      currency,
                    )}
                  </strong>
                </div>
                <div className="statement-row">
                  <span>{t("VAT on paid invoices")}</span>
                  <strong>{money(vat(true), currency)}</strong>
                </div>
                <div className="statement-row">
                  <span>{t("VAT on unpaid invoices")}</span>
                  <strong>{money(vat(false), currency)}</strong>
                </div>
                <div className="statement-total">
                  <span>{t("Total sales VAT")}</span>
                  <strong>{money(vat(true) + vat(false), currency)}</strong>
                </div>
                <div className="statement-section-title">
                  {t("Sales and purchases")}
                </div>
                {vatLine(
                  t("VAT on sales"),
                  t(
                    "VAT on sales invoices issued, and on business income where you entered it.",
                  ),
                  bothSides.sales,
                  bothSides.onSales,
                )}
                {vatLine(
                  t("VAT on purchases"),
                  t(
                    "VAT on supplier invoices, and on business costs where you entered it.",
                  ),
                  bothSides.purchases,
                  bothSides.onPurchases,
                )}
                <div className="statement-total">
                  <span>{t("Sales minus purchases")}</span>
                  <strong>{money(bothSides.difference, currency)}</strong>
                </div>
                <p className="report-caveat">
                  {bothSides.unknown.length
                    ? t(
                        "{count} business costs have no VAT recorded and are not counted. ",
                        { count: bothSides.unknown.length },
                      )
                    : ""}
                  {t(
                    "Not all purchase VAT can be claimed back, and foreign suppliers can follow other rules. Check with your accountant before preparing a return.",
                  )}
                </p>
              </>
            ) : tab === "cash" ? (
              cash ? (
                <>
                  <div className="statement-row">
                    <span>{t("Opening balance")}</span>
                    <strong>{money(cash.opening, currency)}</strong>
                  </div>
                  {line(
                    t("Money in"),
                    t(
                      "Every transaction into your bank accounts, business or not.",
                    ),
                    cash.moneyIn,
                  )}
                  {line(
                    t("Money out"),
                    t(
                      "Every transaction out of your bank accounts, business or not.",
                    ),
                    cash.moneyOut,
                  )}
                  {cash.transfers.length > 0 &&
                    line(
                      t("Transfers between accounts"),
                      t("These cancel out when both accounts are in Evora."),
                      cash.transfers,
                    )}
                  <div className="statement-total">
                    <span>{t("Closing balance")}</span>
                    <strong>{money(cash.closing, currency)}</strong>
                  </div>
                  <p className="report-caveat">
                    {t(
                      "Opening balance + money in − money out. This is what your transactions say, not what the bank confirmed. An account that opens during the period starts from its opening balance.",
                    )}
                    {outside > 0 &&
                      " " +
                        plural(
                          outside,
                          "{count} transaction in this period is not in any account and not counted here.",
                          "{count} transactions in this period are not in any account and not counted here.",
                        )}
                  </p>
                </>
              ) : (
                <p className="report-caveat">
                  {t(
                    "Not enough data. Add a bank account with an opening balance on the Cash page, or choose a period after it opened.",
                  )}
                </p>
              )
            ) : (
              <>
                <div className="statement-section-title">
                  {t("Business income")}
                </div>
                {line(
                  t("Payments received"),
                  t("The sum of business transactions with money coming in."),
                  summary.business.moneyIn,
                )}
                <div className="statement-section-title">
                  {t("Business costs")}
                </div>
                {categories.map((c) =>
                  line(
                    t(c.name),
                    t("The sum of business costs in this category."),
                    summary.business.moneyOut.filter(
                      (e) => e.category === c.name,
                    ),
                    c.amount,
                  ),
                )}
                {!categories.length && (
                  <p className="muted">
                    {t("No business costs in this period.")}
                  </p>
                )}
                <div className="statement-subtotal">
                  <span>{t("Total business costs")}</span>
                  <strong>{money(summary.expenses, currency)}</strong>
                </div>
                <div className="statement-total">
                  <span>{t("Business net")}</span>
                  <strong>{money(summary.net, currency)}</strong>
                </div>
                {(summary.unclear.entries.length > 0 ||
                  summary.personal.entries.length > 0) && (
                  <div className="statement-section-title">
                    {t("Not counted above")}
                  </div>
                )}
                {summary.unclear.entries.length > 0 &&
                  line(
                    t("Unclear, still to classify"),
                    t("The sum of transactions nobody has classified yet."),
                    summary.unclear.entries,
                  )}
                {summary.personal.entries.length > 0 &&
                  line(
                    t("Personal, in the director’s loan"),
                    t(
                      "Money you put in − personal spending from company accounts.",
                    ),
                    summary.personal.entries,
                  )}
                <p className="report-caveat">
                  {t(
                    "Counted when money moves. Amounts include VAT, and unpaid invoices are left out. This is a bookkeeping summary, not a statutory financial statement.",
                  )}
                </p>
              </>
            )}
          </div>
        </section>
        <section className="panel report-insights">
          <PanelHeading
            title={t("Business income and costs, last 12 months")}
          />
          <CashFlowChart
            entries={workspace.entries}
            months={12}
            currency={currency}
            variant="report"
          />
          <div className="report-highlight">
            <Hourglass size={19} />
            <div>
              <strong>
                {runway.status === "months"
                  ? t("{months} months of runway", { months: runway.months })
                  : runway.status === "none"
                    ? t("No free cash to cover the monthly burn")
                    : runway.status === "not-burning"
                      ? t("The company is not burning cash")
                      : t("Runway: not enough data")}
              </strong>
              <p>
                {runway.status === "unknown" ? (
                  t(
                    "It needs a confirmed bank balance and three complete months of transactions.",
                  )
                ) : (
                  <>
                    {t("Free cash:")}{" "}
                    <Figure
                      amount={free.amount}
                      currency={currency}
                      explanation={explain.free}
                    />
                    {". "}
                    {runway.monthlyBurn > 0
                      ? t(
                          "Average used a month, over the last three complete months:",
                        )
                      : t(
                          "Average added a month, over the last three complete months:",
                        )}{" "}
                    <Figure
                      amount={Math.abs(runway.monthlyBurn)}
                      currency={currency}
                      explanation={{
                        ...sumOf(
                          t("Average monthly net burn"),
                          t(
                            "Money out − money in, over three complete months, divided by 3. Transfers and money you put in are left out.",
                          ),
                          runway.transactions,
                        ),
                        basis: "estimate",
                      }}
                    />
                    .
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="export-callout">
            <FileSpreadsheet size={23} />
            <h3>{t("Export for your accountant")}</h3>
            <p>
              {t(
                "Export your records as an Excel workbook with a separate tab for each type of record.",
              )}
            </p>
            <Button
              variant="outline"
              onClick={() => exportData("all", period.from, period.to)}
            >
              <Download size={14} />
              {t("Prepare an export")}
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
