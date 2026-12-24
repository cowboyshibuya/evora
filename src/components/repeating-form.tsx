import { useState } from "react";
import { longDate } from "@/lib/cash-view";
import { minorToInput, parseTyped } from "@/lib/money";
import { FREQUENCIES, IMPORTANCE } from "@/lib/transaction-options";
import type { RecurringBill } from "@/lib/types";
import { capital, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { FormDialog } from "./form-dialog";
import { ProjectField } from "./project-field";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

const labels = (values: readonly string[]) =>
  values.map((value) => ({ value, label: capital(value) }));

/** Edits money that repeats, in or out. */
export function RepeatingForm({
  item: bill,
  onClose,
}: {
  item: Partial<RecurringBill>;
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
    ),
    [direction, setDirection] = useState<string>(bill.direction || "out"),
    [endDate, setEndDate] = useState(bill.endDate || ""),
    [project, setProject] = useState(bill.project || ""),
    income = direction === "in";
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
    scope: income ? "business" : scope,
    direction,
    endDate: endDate || null,
    project,
    foreignCurrency: bill.foreignCurrency || "",
    status,
  });
  return (
    <FormDialog
      title={
        bill.id
          ? "Edit repeating payment"
          : bill.supplier
            ? "Confirm repeating payment"
            : "Add repeating payment"
      }
      submitLabel={bill.id ? "Save changes" : "Confirm"}
      onClose={onClose}
      onSubmit={() =>
        send(
          bill.id ? "PUT" : "POST",
          bill.id ? `bills/${bill.id}` : "bills",
          values("confirmed"),
          "Saved. The forecast is up to date.",
        )
      }
    >
      <Field label="Direction">
        <Select
          label="Direction"
          value={direction}
          onValueChange={setDirection}
          options={[
            { value: "out", label: "Money out" },
            { value: "in", label: "Money in" },
          ]}
        />
      </Field>
      <Field
        label={income ? "Client" : "Supplier"}
        hint="Use the name your bank shows, so new payments are matched."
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
        <Field label="Last date (optional)">
          <Input
            type="date"
            min={nextDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
      </div>
      {!income && (
        <div className="form-grid">
          <Field label="Importance">
            <Select
              label="Importance"
              value={importance}
              onValueChange={setImportance}
              options={labels(IMPORTANCE)}
            />
          </Field>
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
        </div>
      )}
      <ProjectField value={project} onChange={setProject} />
      {bill.id && bill.status === "confirmed" && (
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
          It stopped
        </Button>
      )}
    </FormDialog>
  );
}
