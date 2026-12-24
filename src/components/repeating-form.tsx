import { t, useI18n } from "@/lib/i18n/react";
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
import { FormMore } from "./ui/form-more";
import { Field, Input } from "./ui/input";
import { SegmentedControl } from "./ui/segmented-control";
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
  useI18n();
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
          ? t("Edit repeating payment")
          : bill.supplier
            ? t("Confirm repeating payment")
            : t("Add repeating payment")
      }
      submitLabel={bill.id ? t("Save changes") : t("Confirm")}
      onClose={onClose}
      onSubmit={() =>
        send(
          bill.id ? "PUT" : "POST",
          bill.id ? `bills/${bill.id}` : "bills",
          values("confirmed"),
          t("Saved. The forecast is up to date."),
        )
      }
    >
      <SegmentedControl
        label={t("Direction")}
        value={direction}
        onValueChange={setDirection}
        options={[
          { value: "in", label: t("Money in") },
          { value: "out", label: t("Money out") },
        ]}
      />
      <Field
        label={income ? t("Client") : t("Supplier")}
        hint={t("Use the name your bank shows, so new payments are matched.")}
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
          label={t("Amount ({currency})", { currency })}
          hint={
            bill.foreignCurrency
              ? t(
                  "Billed in {foreignCurrency}. This is the last amount in {currency}.",
                  { foreignCurrency: bill.foreignCurrency, currency },
                )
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
        <Field label={t("Repeats")}>
          <Select
            label={t("Repeats")}
            value={frequency}
            onValueChange={setFrequency}
            options={labels(FREQUENCIES)}
          />
        </Field>
      </div>
      <Field label={t("Next date")}>
        <Input
          required
          type="date"
          value={nextDate}
          onChange={(e) => setNextDate(e.target.value)}
        />
      </Field>
      <FormMore
        open={Boolean(bill.id)}
        contains={
          income ? t("Last date, project") : t("Last date, importance, project")
        }
      >
        <Field label={t("Last date (optional)")}>
          <Input
            type="date"
            min={nextDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
        {!income && (
          <div className="form-grid">
            <Field label={t("Importance")}>
              <Select
                label={t("Importance")}
                value={importance}
                onValueChange={setImportance}
                options={labels(IMPORTANCE)}
              />
            </Field>
            <Field label={t("Counts as")}>
              <Select
                label={t("Counts as")}
                value={scope}
                onValueChange={setScope}
                options={[
                  { value: "business", label: t("A business cost") },
                  { value: "personal", label: t("Personal spending") },
                ]}
              />
            </Field>
          </div>
        )}
        <ProjectField value={project} onChange={setProject} />
      </FormMore>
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
                t("{supplier} is out of the forecast from {date}.", {
                  supplier,
                  date: longDate(today()),
                }),
              ).then(onClose, showError);
            } catch (e) {
              showError(e);
            }
          }}
        >
          {t("It stopped")}
        </Button>
      )}
    </FormDialog>
  );
}
