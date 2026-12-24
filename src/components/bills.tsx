import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { sumOf } from "@/lib/cash-view";
import { monthlyCost, type BillStatus } from "@/lib/recurring";
import type { RecurringBill } from "@/lib/types";
import { capital, money, shortDate } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { RepeatingForm } from "./repeating-form";
import { SummaryStrip } from "./summary-strip";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";

export function Bills() {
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
        "Monthly payments + yearly payments ÷ 12 + quarterly payments ÷ 3. The total is rounded once.",
        [],
        items.map(({ bill }) => ({
          label: bill.supplier,
          amount: monthlyCost([bill]),
          note: `${money(bill.amount, currency)} ${bill.frequency}`,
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
      <PageHeader
        title="Repeating payments"
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            Add repeating payment
          </Button>
        }
      />
      <SummaryStrip
        columns="four"
        currency={currency}
        items={[
          { ...monthly("Coming in, a month", income), tone: "income" },
          monthly("Going out, a month", bills),
          monthly("Essential bills", bySize("essential")),
          monthly("Optional bills", bySize("optional")),
        ]}
      />
      {personal.length > 0 && (
        <p className="page-note">
          Going out includes{" "}
          {money(monthlyCost(personal.map((b) => b.bill)), currency)} a month of
          personal bills paid by the company. They count in the forecast, not in
          business costs.
        </p>
      )}
      {proposals.length > 0 && (
        <section
          className="panel classify-panel"
          aria-label="Repeating payments found in your transactions"
        >
          <PanelHeading title="Found in your transactions" />
          <p className="panel-note">
            These payments repeat. Confirm the ones you expect again, so the
            forecast can count them.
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
                    {p.direction === "in" ? "Money in" : "Money out"} ·{" "}
                    {money(p.amount, currency)} {p.frequency} · next around{" "}
                    {shortDate(p.nextDate)} · seen {transactions.length} times
                    {isNew && p.direction === "out"
                      ? " · New subscription"
                      : ""}
                  </small>
                </div>
                {canEdit && (
                  <div className="classify-actions">
                    <Button
                      size="sm"
                      aria-label={`Confirm ${p.supplier}`}
                      onClick={() => setEditing(values)}
                    >
                      Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`${p.supplier} does not repeat`}
                      onClick={() =>
                        send(
                          "POST",
                          "bills",
                          {
                            ...values,
                            importance: "optional",
                            status: "dismissed",
                          },
                          "It will not be suggested again.",
                        ).catch(showError)
                      }
                    >
                      Does not repeat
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
        aria-label="Money coming in"
      >
        <PanelHeading title="Money coming in" />
        <RepeatingTable
          rows={income}
          onEdit={setEditing}
          empty="No repeating income. Open a transaction and set it to repeat, or add one here."
        />
      </section>
      <section
        className="panel full-table-panel cash-section"
        aria-label="Money going out"
      >
        <PanelHeading title="Money going out" />
        <RepeatingTable
          rows={bills}
          onEdit={setEditing}
          empty="Without your bills, the forecast cannot see what has to be paid next."
        />
      </section>
      {ended.length > 0 && (
        <section className="panel cash-section" aria-label="Ended">
          <PanelHeading title="Ended" />
          {ended.map((bill) => (
            <div className="classify-row" key={bill.id}>
              <div>
                <strong>{bill.supplier}</strong>
                <small>
                  {bill.direction === "in" ? "Money in" : "Money out"} ·{" "}
                  {money(bill.amount, currency)} {bill.frequency}
                  {bill.status === "confirmed" && bill.endDate
                    ? ` · Last date ${shortDate(bill.endDate)}`
                    : ""}
                </small>
              </div>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Start ${bill.supplier} again`}
                  onClick={() => setEditing({ ...bill, endDate: null })}
                >
                  Start again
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
  const { workspace, canEdit } = useWorkspace(),
    currency = workspace.company?.currency;
  if (!rows.length)
    return (
      <Empty
        icon={<Repeat size={24} />}
        title="Nothing repeats yet"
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
          header: "Name",
          cell: ({ bill, missed, increase }) => (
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
                  Price up from{" "}
                  {money(increase.from, increase.currency || currency)} to{" "}
                  {money(increase.to, increase.currency || currency)} on{" "}
                  {shortDate(increase.date)}
                </small>
              )}
              {missed && (
                <small className="danger">
                  No {bill.direction === "in" ? "payment" : "charge"} found for{" "}
                  {shortDate(missed)}
                </small>
              )}
              <small>
                {[
                  bill.direction === "out" && capital(bill.importance),
                  bill.scope === "personal" && "Personal",
                  bill.project && `Project: ${bill.project}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
          ),
        },
        {
          id: "amount",
          header: "Amount",
          cell: ({ bill }) =>
            `${money(bill.amount, currency)} ${bill.frequency}`,
          align: "right",
          cellClassName: "right",
        },
        {
          id: "next",
          header: "Next",
          cell: ({ bill, nextDue }) => (
            <span className="cell-stack">
              {nextDue && shortDate(nextDue)}
              {bill.endDate && <small>Until {shortDate(bill.endDate)}</small>}
            </span>
          ),
        },
        {
          id: "last",
          header: "Last payment",
          cell: ({ charges }) => {
            const last = charges.at(-1);
            return last ? (
              <span className="cell-stack">
                {shortDate(last.date)}
                <small>{money(Math.abs(last.amount), currency)}</small>
              </span>
            ) : (
              "None yet"
            );
          },
        },
        {
          id: "monthly",
          header: "A month",
          cell: ({ bill }) => money(monthlyCost([bill]), currency),
          align: "right",
          cellClassName: "right",
        },
      ]}
    />
  );
}
