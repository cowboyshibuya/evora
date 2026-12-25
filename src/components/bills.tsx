import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { sumOf } from "@/lib/cash-view";
import { monthlyCost, type BillStatus } from "@/lib/recurring";
import type { RecurringBill } from "@/lib/types";
import { capital, money, shortDate } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageActions, PanelHeading, PartyAvatar } from "./common";
import { RepeatingForm } from "./repeating-form";
import { SummaryStrip } from "./summary-strip";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";

export function Bills() {
  useI18n();
  const { workspace, canEdit } = useWorkspace(),
    { bills, income, ended, proposals } = useCash(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    [editing, setEditing] = useState<Partial<RecurringBill> | null>(null);
  const monthly = (label: string, items: BillStatus[]) => ({
    label,
    amount: monthlyCost(items.map((b) => b.bill)),
    explanation: {
      ...sumOf(
        label,
        t(
          "Monthly payments + yearly payments ÷ 12 + quarterly payments ÷ 3. The total is rounded once.",
        ),
        [],
        items.map(({ bill }) => ({
          label: bill.supplier,
          amount: monthlyCost([bill]),
          note: `${money(bill.amount, currency)} ${t(bill.frequency)}`,
        })),
      ),
      basis: "estimate" as const,
    },
  });
  const personal = bills.filter((b) => b.bill.scope === "personal"),
    bySize = (importance: string) =>
      bills.filter((b) => b.bill.importance === importance);
  return (
    <>
      <PageActions>
        <Button disabled={!canEdit} onClick={() => setEditing({})}>
          <Plus size={16} />
          {t("Add repeating payment")}
        </Button>
      </PageActions>
      <SummaryStrip
        columns="four"
        currency={currency}
        items={[
          { ...monthly(t("Coming in, a month"), income), tone: "income" },
          monthly(t("Going out, a month"), bills),
          monthly(t("Essential bills"), bySize("essential")),
          monthly(t("Optional bills"), bySize("optional")),
        ]}
      />
      {personal.length > 0 && (
        <p className="page-note">
          {t(
            "Going out includes {amount} a month of personal bills paid by the company. They count in the forecast, not in business costs.",
            {
              amount: money(monthlyCost(personal.map((b) => b.bill)), currency),
            },
          )}
        </p>
      )}
      {proposals.length > 0 && (
        <section
          className="panel classify-panel"
          aria-label={t("Repeating payments found in your transactions")}
        >
          <PanelHeading title={t("Found in your transactions")} />
          <p className="panel-note">
            {t(
              "These payments repeat. Confirm the ones you expect again, so the forecast can count them.",
            )}
          </p>
          {proposals.map((p) => {
            const { transactions, isNew, match: _match, ...values } = p;
            return (
              <div
                className="classify-row"
                key={`${p.direction}:${p.match}:${p.amount}`}
              >
                <div>
                  <strong>{p.supplier}</strong>
                  <small>
                    {p.direction === "in" ? t("Money in") : t("Money out")}{" "}
                    {t(
                      "· {amount} {frequency} · next around {date} · seen {count} times",
                      {
                        amount: money(p.amount, currency),
                        frequency: t(p.frequency),
                        date: shortDate(p.nextDate),
                        count: transactions.length,
                      },
                    )}
                    {isNew && p.direction === "out"
                      ? t(" · New subscription")
                      : ""}
                  </small>
                </div>
                {canEdit && (
                  <div className="classify-actions">
                    <Button
                      variant="outline"
                      aria-label={t("Confirm {supplier}", {
                        supplier: p.supplier,
                      })}
                      onClick={() => setEditing(values)}
                    >
                      {t("Confirm")}
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={t("{supplier} does not repeat", {
                        supplier: p.supplier,
                      })}
                      onClick={() =>
                        send(
                          "POST",
                          "bills",
                          {
                            ...values,
                            importance: "optional",
                            status: "dismissed",
                          },
                          t("It will not be suggested again."),
                        ).catch(showError)
                      }
                    >
                      {t("Does not repeat")}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
      <section
        className="panel full-table-panel cash-section"
        aria-label={t("Money coming in")}
      >
        <PanelHeading title={t("Money coming in")} />
        <RepeatingTable
          rows={income}
          onEdit={setEditing}
          empty={t(
            "No repeating income. Open a transaction and set it to repeat, or add one here.",
          )}
        />
      </section>
      <section
        className="panel full-table-panel cash-section"
        aria-label={t("Money going out")}
      >
        <PanelHeading title={t("Money going out")} />
        <RepeatingTable
          rows={bills}
          onEdit={setEditing}
          empty={t(
            "Without your bills, the forecast cannot see what has to be paid next.",
          )}
        />
      </section>
      {ended.length > 0 && (
        <section className="panel cash-section" aria-label={t("Ended")}>
          <PanelHeading title={t("Ended")} />
          {ended.map((bill) => (
            <div className="classify-row" key={bill.id}>
              <div>
                <strong>{bill.supplier}</strong>
                <small>
                  {bill.direction === "in" ? t("Money in") : t("Money out")} ·{" "}
                  {money(bill.amount, currency)} {t(bill.frequency)}
                  {bill.status === "confirmed" && bill.endDate
                    ? " " +
                      t("· Last date {date}", { date: shortDate(bill.endDate) })
                    : ""}
                </small>
              </div>
              {canEdit && (
                <Button
                  variant="outline"
                  aria-label={t("Start {supplier} again", {
                    supplier: bill.supplier,
                  })}
                  onClick={() => setEditing({ ...bill, endDate: null })}
                >
                  {t("Start again")}
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
      {editing && (
        <RepeatingForm item={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function RepeatingTable({
  rows,
  onEdit,
  empty,
}: {
  rows: BillStatus[];
  onEdit: (item: RecurringBill) => void;
  empty: string;
}) {
  useI18n();
  const { workspace, canEdit } = useWorkspace(),
    currency = workspace.company?.currency;
  if (!rows.length)
    return (
      <Empty
        icon={<Repeat size={24} />}
        title={t("Nothing repeats yet")}
        description={empty}
      />
    );
  return (
    <DataTable
      rows={rows}
      rowKey={(b) => b.bill.id}
      columns={[
        {
          id: "name",
          header: t("Name"),
          cell: ({ bill, missed, increase }) => (
            <span className="party-cell">
              <PartyAvatar name={bill.supplier} />
              <span className="cell-stack">
                <button
                  className="text-link"
                  disabled={!canEdit}
                  onClick={() => onEdit(bill)}
                >
                  {bill.supplier}
                </button>
                {increase && (
                  <small className="danger">
                    {t("Price up from {amount} to {amount2} on {date}", {
                      amount: money(
                        increase.from,
                        increase.currency || currency,
                      ),
                      amount2: money(
                        increase.to,
                        increase.currency || currency,
                      ),
                      date: shortDate(increase.date),
                    })}
                  </small>
                )}
                {missed && (
                  <small className="danger">
                    {bill.direction === "in"
                      ? t("No payment found for {date}", {
                          date: shortDate(missed),
                        })
                      : t("No charge found for {date}", {
                          date: shortDate(missed),
                        })}
                  </small>
                )}
                <small>
                  {[
                    bill.direction === "out" && t(capital(bill.importance)),
                    bill.scope === "personal" && t("Personal"),
                    bill.project &&
                      t("Project: {project}", { project: bill.project }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </span>
          ),
        },
        {
          id: "amount",
          header: t("Amount"),
          cell: ({ bill }) =>
            `${money(bill.amount, currency)} ${t(bill.frequency)}`,
          align: "right",
          cellClassName: "right",
        },
        {
          id: "next",
          header: t("Next"),
          cell: ({ bill, nextDue }) => (
            <span className="cell-stack">
              {nextDue && shortDate(nextDue)}
              {bill.endDate && (
                <small>
                  {t("Until {date}", { date: shortDate(bill.endDate) })}
                </small>
              )}
            </span>
          ),
        },
        {
          id: "last",
          header: t("Last payment"),
          cell: ({ charges }) => {
            const last = charges.at(-1);
            return last ? (
              <span className="cell-stack">
                {shortDate(last.date)}
                <small>{money(Math.abs(last.amount), currency)}</small>
              </span>
            ) : (
              t("None yet")
            );
          },
        },
        {
          id: "monthly",
          header: t("A month"),
          cell: ({ bill }) => money(monthlyCost([bill]), currency),
          align: "right",
          cellClassName: "right",
        },
      ]}
    />
  );
}
