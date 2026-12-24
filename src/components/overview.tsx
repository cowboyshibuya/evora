import { t, useI18n, plural } from "@/lib/i18n/react";
import { invoiceFinancialColumns } from "./invoice-columns";
import { CashFlowChart } from "./cash-flow-chart";
import { DataTable } from "./ui/data-table";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  Download,
  Landmark,
  Plus,
  Repeat,
  ScrollText,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";
import { addDays, format, parseISO } from "date-fns";
import { useCash } from "@/hooks/use-cash";
import { likelyCauses } from "@/lib/cash";
import {
  longDate,
  lowestPointReason,
  sumOf,
  type Explanation,
} from "@/lib/cash-view";
import { categoryTotals, summarize } from "@/lib/finance";
import { expectedTotals } from "@/lib/upcoming";
import { BriefDialog } from "./brief-dialog";
import { Figure } from "./figure";
import { SummaryStrip } from "./summary-strip";
import { cn, money, shortDate, today } from "@/lib/utils";
import {
  Avatar,
  CheckButton,
  Logo,
  Empty,
  FileIcon,
  PageHeader,
  PanelHeading,
} from "./common";
import { isOutstandingInvoice } from "@/lib/invoices";
import { Button } from "./ui/button";
import { PeriodPicker, periodLabel, usePeriod } from "./period-picker";
import { Select } from "./ui/select";

const DUE_SOON_DAYS = 14;

export function Overview() {
  useI18n();
  const { workspace, createEntry, openEntry, saveEntry, exportData, canEdit } =
      useWorkspace(),
    { entries, company } = workspace,
    { period, setPeriod } = usePeriod(),
    [months, setMonths] = useState("6"),
    [brief, setBrief] = useState(false);
  const current = summarize(entries, period.from, period.to);
  const outstanding = entries.filter(
    (e) => isOutstandingInvoice(e) && e.data.direction !== "payable",
  );
  const events = entries
      .filter((e) => e.kind === "event" && e.status === "pending")
      .sort((a, b) => a.date.localeCompare(b.date)),
    docs = entries.filter((e) => e.kind === "document").slice(0, 3);
  const expenses = categoryTotals(entries, period.from, period.to),
    colors = [
      "var(--primary)",
      "var(--chart-2)",
      "var(--chart-3)",
      "var(--chart-4)",
      "var(--chart-5)",
    ];
  const view = useCash(),
    { position, forecast, explain, free } = view,
    currency = company?.currency,
    soon = format(addDays(parseISO(today()), DUE_SOON_DAYS), "yyyy-MM-dd"),
    due = view.items.filter((i) => i.amount < 0 && i.date <= soon),
    differences = position.accounts.filter((r) => r.difference),
    coming = expectedTotals(view.items.filter((i) => i.date <= soon)).in,
    filings = workspace.deadlines.filter(
      (d) => d.status !== "filed" && d.date <= soon,
    );
  const stats: {
    label: string;
    amount: number | null;
    icon: typeof Wallet;
    explanation: Explanation;
    note: string;
  }[] = [
    {
      label: t("Cash in the bank"),
      amount: position.confirmed,
      icon: Landmark,
      explanation: explain.cash,
      note: position.confirmedOn
        ? t("Confirmed for {date}", { date: longDate(position.confirmedOn) })
        : explain.cash.note!,
    },
    {
      label: t("Free to spend"),
      amount: free.amount,
      icon: Wallet,
      explanation: explain.free,
      note:
        free.amount === null
          ? explain.free.note!
          : [
              t("Estimate. {amount} is protected.", {
                amount: money(free.protected, currency),
              }),
              free.missing.length &&
                t("Not included: {value}.", {
                  value: free.missing.map((m) => t(m)).join(t(", and ")),
                }),
            ]
              .filter(Boolean)
              .join(" "),
    },
    {
      label: t("Lowest point in 90 days"),
      amount: forecast?.lowest.balance ?? null,
      icon: TrendingDown,
      explanation: explain.lowest,
      note: forecast
        ? t("Estimate. {value}.", { value: lowestPointReason(view, today()) })
        : explain.lowest.note!,
    },
    {
      label: t("Monthly recurring revenue"),
      amount: workspace.plans.length ? view.revenue.amount : null,
      icon: Repeat,
      explanation: explain.mrr,
      note: workspace.plans.length
        ? plural(
            view.revenue.customers,
            "{count} paying customer. {amount} at the start of the month.",
            "{count} paying customers. {amount} at the start of the month.",
            { amount: money(view.movement[0].start, currency) },
          )
        : explain.mrr.note!,
    },
  ];
  return (
    <>
      <PageHeader
        title={t("Overview")}
        actions={
          <>
            <PeriodPicker period={period} onChange={setPeriod} />
            <Button variant="outline" onClick={() => setBrief(true)}>
              <ScrollText size={15} />
              {t("CFO brief")}
            </Button>
            <Button
              variant="outline"
              onClick={() => exportData("all", period.from, period.to)}
            >
              <Download size={15} />
              {t("Export")}
            </Button>
          </>
        }
      />
      {brief && <BriefDialog onClose={() => setBrief(false)} />}
      {differences.map((r) => (
        <div className="notice" role="status" key={r.account.id}>
          <strong>
            {t("{amount} is unexplained in {name}", {
              amount: money(Math.abs(r.difference!), currency),
              name: r.account.name,
            })}
          </strong>
          <p>
            {t(
              "The bank showed {amount} on {date}. Your transactions add up to {amount2}. Likely causes:",
              {
                amount: money(r.check!.balance, currency),
                date: longDate(r.check!.date),
                amount2: money(r.expected, currency),
              },
            )}
          </p>
          <ul>
            {likelyCauses(r, entries).map((cause) => (
              <li key={cause}>{cause}</li>
            ))}
          </ul>
          <Link className="text-link" to="/$page" params={{ page: "cash" }}>
            {t("Compare on the Cash page")}
          </Link>
        </div>
      ))}
      <div className="metrics-grid">
        {stats.map((stat) => (
          <section className="metric-card" key={stat.label}>
            <div className="metric-label">
              <span>{stat.label}</span>
              <stat.icon size={17} />
            </div>
            <div className="metric-value">
              <Figure
                amount={stat.amount}
                currency={currency}
                explanation={stat.explanation}
              />
            </div>
            <p className="metric-note">{stat.note}</p>
          </section>
        ))}
      </div>
      <div className="overview-equal-grid">
        <section className="panel" aria-label={t("Bills due in 14 days")}>
          <PanelHeading
            title={t("Due in the next {days} days", { days: DUE_SOON_DAYS })}
            action={
              <Link
                className="text-link"
                to="/$page"
                params={{ page: "upcoming" }}
              >
                {t("All upcoming")}
                <ArrowUpRight size={14} />
              </Link>
            }
          />
          <div className="statement-body">
            {due.map((item) => (
              <div className="statement-row" key={item.id}>
                <span>
                  {item.title}
                  <small>
                    {shortDate(item.date, "d MMM")}
                    {item.note ? ` · ${item.note}` : ""}
                  </small>
                </span>
                <strong>{money(-item.amount, currency)}</strong>
              </div>
            ))}
            {due.length > 0 ? (
              <div className="statement-total">
                <span>{t("Total")}</span>
                <strong>
                  {money(-due.reduce((s, i) => s + i.amount, 0), currency)}
                </strong>
              </div>
            ) : (
              <p className="field-hint">
                {view.bills.length
                  ? t("No known bill is due before then.")
                  : t(
                      "Not enough data. Confirm your recurring bills to see what is due.",
                    )}
              </p>
            )}
            {coming > 0 && (
              <p className="field-hint">
                {t("{amount} is expected in by then.", {
                  amount: money(coming, currency),
                })}
              </p>
            )}
            {filings.map((d) => (
              <p className="field-hint" key={d.id}>
                <Link
                  className="text-link"
                  to="/$page"
                  params={{ page: "deadlines" }}
                >
                  {t(d.title)}
                </Link>
                {": "}
                {d.date < today()
                  ? t("was due on {date}", { date: shortDate(d.date) })
                  : t("is due on {date}", { date: shortDate(d.date) })}
                {d.status === "to confirm" ? t(", date to confirm") : ""}.
              </p>
            ))}
          </div>
        </section>
        <section className="panel" aria-label={t("This week")}>
          <PanelHeading title={t("What to do this week")} />
          <ol className="action-list">
            {view.actions.map(({ id, title, reason, target }) => (
              <li key={id}>
                {"page" in target ? (
                  <Link to="/$page" params={{ page: target.page }}>
                    {title}
                  </Link>
                ) : (
                  <button onClick={() => openEntry(target.entry)}>
                    {title}
                  </button>
                )}
                <p>{reason}</p>
              </li>
            ))}
          </ol>
          {!view.actions.length && (
            <p className="panel-note">
              {position.confirmed === null
                ? explain.cash.note
                : t(
                    "Nothing needs you this week, as far as these records show.",
                  )}
            </p>
          )}
        </section>
      </div>
      <SummaryStrip
        currency={currency}
        items={[
          {
            label: t("Business income · {label}", {
              label: periodLabel(period),
            }),
            amount: current.income,
            explanation: sumOf(
              t("Business income"),
              t("The sum of business transactions with money coming in."),
              current.business.moneyIn,
            ),
          },
          {
            label: t("Business costs · {label}", {
              label: periodLabel(period),
            }),
            amount: current.expenses,
            explanation: sumOf(
              t("Business costs"),
              t("The sum of business transactions with money going out."),
              current.business.moneyOut,
            ),
          },
          {
            label: t("Unpaid client invoices"),
            amount: outstanding.reduce((s, e) => s + e.amount, 0),
            explanation: sumOf(
              t("Unpaid client invoices"),
              t("The sum of sent invoices that are not paid, including VAT."),
              outstanding,
            ),
          },
        ]}
      />
      <div className="overview-top-grid">
        <section className="panel cashflow-panel">
          <PanelHeading
            title={t("Business income and costs")}
            action={
              <Select
                className="compact-select"
                label={t("Cash flow chart period")}
                value={months}
                onValueChange={setMonths}
                options={[
                  { value: "6", label: t("Last 6 months") },
                  { value: "3", label: t("Last 3 months") },
                  { value: "12", label: t("Last 12 months") },
                ]}
              />
            }
          />
          <div className="chart-meta">
            <span>
              <i className="legend-dot green" />
              {t("Income")}
            </span>
            <span>
              <i className="legend-dot gray" />
              {t("Expenses")}
            </span>
            <span className="chart-currency">{company?.currency}</span>
          </div>
          <CashFlowChart
            entries={entries}
            months={Number(months)}
            currency={company?.currency}
          />
          <div className="chart-footer">
            <span>
              <span className="live-dot" />
              {t("Months without transactions are blank")}
            </span>
            <Link to="/$page" params={{ page: "reports" }}>
              {t("View reports")}
              <ArrowUpRight size={13} />
            </Link>
          </div>
        </section>
        <section className="panel upcoming-panel">
          <PanelHeading
            title={t("Coming up")}
            action={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Add reminder")}
                disabled={!canEdit}
                onClick={() => createEntry("event")}
              >
                <Plus size={18} />
              </Button>
            }
          />
          <div className="upcoming-list">
            {events.slice(0, 3).map((event) => (
              <div className="upcoming-item" key={event.id}>
                <div
                  className={cn("date-tile", event.date === today() && "today")}
                >
                  <span>{shortDate(event.date, "MMM")}</span>
                  <strong>{shortDate(event.date, "dd")}</strong>
                </div>
                <button
                  className="upcoming-description"
                  onClick={() => openEntry(event)}
                >
                  <strong>{event.title}</strong>
                  <span>
                    {t(event.category)} <i>·</i>{" "}
                    {String(event.data.time || t("All day"))}
                  </span>
                </button>
                <CheckButton
                  disabled={!canEdit}
                  checked={false}
                  label={t("Complete {value0}", { value0: event.title })}
                  onClick={() =>
                    saveEntry({ ...event, status: "done" }, event.id).catch(
                      (e) => toast.error(e.message, { duration: Infinity }),
                    )
                  }
                />
              </div>
            ))}
            {!events.length && (
              <Empty
                title={t("No reminders")}
                description={t("Add a reminder for your next important date.")}
              />
            )}
          </div>
          <Link
            className="panel-bottom-link"
            to="/$page"
            params={{ page: "calendar" }}
          >
            {t("Open calendar")}
            <ArrowRight size={14} />
          </Link>
        </section>
      </div>
      <div className="overview-middle-grid">
        <section className="panel invoices-panel">
          <PanelHeading
            title={t("Unpaid client invoices")}
            action={
              <Link
                className="text-link"
                to="/$page"
                params={{ page: "invoices" }}
              >
                {t("View all")}
                <ArrowUpRight size={14} />
              </Link>
            }
          />
          <>
            <DataTable
              variant="dashboard"
              rows={outstanding
                .sort((a, b) => a.date.localeCompare(b.date))
                .slice(0, 4)}
              rowKey={(invoice) => invoice.id}
              columns={[
                {
                  id: "invoice",
                  header: t("Client / Invoice"),
                  cell: (invoice) => (
                    <button
                      className="client-cell"
                      onClick={() => openEntry(invoice)}
                    >
                      <Avatar name={String(invoice.data.client)} tone="party" />
                      <span>
                        <strong>{String(invoice.data.client)}</strong>
                        <small>{String(invoice.data.number)}</small>
                      </span>
                    </button>
                  ),
                },
                ...invoiceFinancialColumns(company?.currency),
                {
                  id: "actions",
                  header: null,
                  cell: (invoice) => (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("Open invoice {value0}", {
                        value0: invoice.data.number,
                      })}
                      onClick={() => openEntry(invoice)}
                    >
                      <ChevronRight size={15} />
                    </Button>
                  ),
                },
              ]}
            />
            {!outstanding.length && (
              <Empty
                title={t("No unpaid invoices")}
                description={t("Sent invoices stay here until they are paid.")}
              />
            )}
          </>
        </section>
        <section className="panel expense-panel">
          <PanelHeading title={t("Business costs by category")} />
          <div className="expense-total">
            {money(current.expenses, company?.currency)}
            <span>{periodLabel(period).toLocaleLowerCase()}</span>
          </div>
          <div className="expense-bar" aria-hidden="true">
            {expenses.slice(0, 5).map((e, i) => (
              <span
                key={t(e.name)}
                style={{
                  width: `${(e.amount / current.expenses) * 100}%`,
                  background: colors[i],
                }}
              />
            ))}
          </div>
          <div className="expense-breakdown">
            {expenses.slice(0, 4).map((e, i) => (
              <div key={t(e.name)}>
                <span>
                  <i style={{ background: colors[i] }} />
                  {t(e.name)}
                </span>
                <strong>{money(e.amount, company?.currency)}</strong>
              </div>
            ))}
            {!expenses.length && (
              <p className="muted">{t("No expenses in this period.")}</p>
            )}
          </div>
        </section>
      </div>
      <section className="recent-documents">
        <div className="section-heading">
          <h2>{t("Recently added documents")}</h2>
          <Link
            className="text-link"
            to="/$page"
            params={{ page: "documents" }}
          >
            {t("All documents")}
            <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="recent-document-grid">
          {docs.map((doc) => (
            <button
              className="recent-document"
              key={doc.id}
              onClick={() => openEntry(doc)}
            >
              <FileIcon name={doc.title} />
              <span>
                <strong>{doc.title}</strong>
                <small>
                  {t(doc.category)} <i>·</i> {shortDate(doc.date, "dd MMM")}
                </small>
              </span>
              <Download size={15} />
            </button>
          ))}
          {!docs.length && (
            <div className="muted no-documents">{t("No documents yet.")}</div>
          )}
        </div>
      </section>
      <footer className="overview-footnote">
        <Logo variant="monochrome" />
      </footer>
    </>
  );
}
