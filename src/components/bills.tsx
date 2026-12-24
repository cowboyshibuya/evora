import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { longDate, sumOf } from "@/lib/cash-view";
import { minorToInput, parseTyped } from "@/lib/money";
import { monthlyCost, type BillStatus } from "@/lib/recurring";
import { FREQUENCIES, IMPORTANCE } from "@/lib/transaction-options";
import type { RecurringBill } from "@/lib/types";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { FormDialog } from "./form-dialog";
import { SummaryStrip } from "./summary-strip";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const labels = (values: readonly string[]) =>
  values.map((value) => ({ value, label: capital(value) }));

export function Bills() {
  const { workspace, canEdit } = useWorkspace(),
    { bills, proposals } = useCash(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    [editing, setEditing] = useState<Partial<RecurringBill> | null>(null);
  const cost = (label: string, items: BillStatus[]) => ({
    label,
    amount: monthlyCost(items.map((b) => b.bill)),
    explanation: {
      ...sumOf(
        label,
        "Monthly bills + yearly bills ÷ 12 + quarterly bills ÷ 3. The total is rounded once.",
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
  const personal = bills.filter((b) => b.bill.scope === "personal");
  return (
    <>
      <PageHeader
        title="Recurring bills"
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            Add bill
          </Button>
        }
      />
      <SummaryStrip
        columns="four"
        currency={currency}
        items={[
          cost("All bills, a month", bills),
          ...IMPORTANCE.map((importance) =>
            cost(
              capital(importance),
              bills.filter((b) => b.bill.importance === importance),
            ),
          ),
        ]}
      />
      {personal.length > 0 && (
        <p className="page-note">
          This includes{" "}
          {money(monthlyCost(personal.map((b) => b.bill)), currency)} a month of
          personal bills paid by the company. They count in the forecast, not in
          business costs.
        </p>
      )}
      {proposals.length > 0 && (
        <section
          className="panel classify-panel"
          aria-label="Bills found in your transactions"
        >
          <PanelHeading title="Found in your transactions" />
          <p className="panel-note">
            These charges repeat. Confirm the ones you expect again, so the
            forecast can count them.
          </p>
          {proposals.map((p) => (
            <div className="classify-row" key={`${p.match}:${p.amount}`}>
              <div>
                <strong>{p.supplier}</strong>
                <small>
                  {money(p.amount, currency)} {p.frequency} · next around{" "}
                  {shortDate(p.nextDate)} · seen {p.transactions.length} times
                  {p.isNew ? " · New subscription" : ""}
                </small>
              </div>
              {canEdit && (
                <div className="classify-actions">
                  <Button
                    size="sm"
                    aria-label={`Confirm ${p.supplier}`}
                    onClick={() =>
                      setEditing({
                        supplier: p.supplier,
                        amount: p.amount,
                        frequency: p.frequency,
                        nextDate: p.nextDate,
                        anchorDay: p.anchorDay,
                        foreignCurrency: p.foreignCurrency,
                        scope: p.scope,
                      })
                    }
                  >
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${p.supplier} is not a bill`}
                    onClick={() =>
                      send(
                        "POST",
                        "bills",
                        {
                          supplier: p.supplier,
                          amount: p.amount,
                          frequency: p.frequency,
                          nextDate: p.nextDate,
                          anchorDay: p.anchorDay,
                          foreignCurrency: p.foreignCurrency,
                          scope: p.scope,
                          importance: "optional",
                          status: "dismissed",
                        },
                        "It will not be suggested again.",
                      ).catch(showError)
                    }
                  >
                    Not a bill
                  </Button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="panel full-table-panel" aria-label="Confirmed bills">
        <PanelHeading title="Confirmed bills" />
        {bills.length ? (
          <DataTable
            rows={bills}
            rowKey={(b) => b.bill.id}
            columns={[
              {
                id: "supplier",
                header: "Supplier",
                cell: ({ bill, missed, increase }) => (
                  <span className="cell-stack">
                    <button
                      className="text-link"
                      disabled={!canEdit}
                      onClick={() => setEditing(bill)}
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
                        No charge found for {shortDate(missed)}
                      </small>
                    )}
                    {bill.scope === "personal" && <small>Personal</small>}
                  </span>
                ),
              },
              {
                id: "importance",
                header: "Importance",
                cell: ({ bill }) => (
                  <span className="category-badge">
                    {capital(bill.importance)}
                  </span>
                ),
              },
              {
                id: "next",
                header: "Next",
                cell: ({ nextDue }) => shortDate(nextDue),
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
                id: "monthly",
                header: "A month",
                cell: ({ bill }) => money(monthlyCost([bill]), currency),
                align: "right",
                cellClassName: "right",
              },
            ]}
          />
        ) : (
          <Empty
            icon={<Repeat size={24} />}
            title="No confirmed bills"
            description="Without them, the forecast cannot see what has to be paid next."
          />
        )}
      </section>
      {editing && <BillForm bill={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BillForm({
  bill,
  onClose,
}: {
  bill: Partial<RecurringBill>;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency;
  const [supplier, setSupplier] = useState(bill.supplier || ""),
    [amount, setAmount] = useState(
      bill.amount ? minorToInput(bill.amount, currency) : "",
    ),
    [frequency, setFrequency] = useState<string>(bill.frequency || "monthly"),
    [nextDate, setNextDate] = useState(bill.nextDate || today()),
    [importance, setImportance] = useState<string>(bill.importance || "useful"),
    [scope, setScope] = useState<string>(
      bill.scope === "personal" ? "personal" : "business",
    );
  const values = (status: RecurringBill["status"]) => ({
    supplier,
    amount: parseTyped(amount, currency),
    frequency,
    nextDate,
    // A detected bill knows it falls on the 31st even when the next date cannot.
    anchorDay:
      nextDate === bill.nextDate && bill.anchorDay
        ? bill.anchorDay
        : Number(nextDate.slice(8)),
    importance,
    scope,
    foreignCurrency: bill.foreignCurrency || "",
    status,
  });
  return (
    <FormDialog
      title={
        bill.id ? "Edit bill" : bill.supplier ? "Confirm bill" : "Add bill"
      }
      submitLabel={bill.id ? "Save changes" : "Confirm bill"}
      onClose={onClose}
      onSubmit={() =>
        send(
          bill.id ? "PUT" : "POST",
          bill.id ? `bills/${bill.id}` : "bills",
          values("confirmed"),
          "Bill saved. The forecast is up to date.",
        )
      }
    >
      <Field
        label="Supplier"
        hint="Use the name your bank shows, so new charges are matched."
      >
        <Input
          required
          maxLength={240}
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field
          label={`Amount (${currency})`}
          hint={
            bill.foreignCurrency
              ? `Billed in ${bill.foreignCurrency}. This is the last amount in ${currency}.`
              : undefined
          }
        >
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Repeats">
          <Select
            label="Repeats"
            value={frequency}
            onValueChange={setFrequency}
            options={labels(FREQUENCIES)}
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Next date">
          <Input
            required
            type="date"
            value={nextDate}
            onChange={(e) => setNextDate(e.target.value)}
          />
        </Field>
        <Field label="Importance">
          <Select
            label="Importance"
            value={importance}
            onValueChange={setImportance}
            options={labels(IMPORTANCE)}
          />
        </Field>
      </div>
      <Field label="Counts as">
        <Select
          label="Counts as"
          value={scope}
          onValueChange={setScope}
          options={[
            { value: "business", label: "A business cost" },
            { value: "personal", label: "Personal spending" },
          ]}
        />
      </Field>
      {bill.id && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              send(
                "PUT",
                `bills/${bill.id}`,
                values("cancelled"),
                `${supplier} is out of the forecast from ${longDate(today())}.`,
              ).then(onClose, showError);
            } catch (e) {
              showError(e);
            }
          }}
        >
          I cancelled this
        </Button>
      )}
    </FormDialog>
  );
}
