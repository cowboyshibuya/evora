import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { minorToInput, parseTyped } from "@/lib/money";
import type { ForecastItem } from "@/lib/forecast";
import type { PlannedItem, RecurringBill } from "@/lib/types";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty } from "./common";
import { FormDialog } from "./form-dialog";
import { ProjectField } from "./project-field";
import { RepeatingForm } from "./repeating-form";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { FormMore } from "./ui/form-more";
import { Field, Input } from "./ui/input";
import { SegmentedControl } from "./ui/segmented-control";
import { Select } from "./ui/select";

const CERTAINTY = {
  certain: "Certain",
  expected: "Expected",
  possible: "Possible",
};

/** Future money, each line opening the record behind it. */
export function ExpectedTable({
  items,
  limit,
}: {
  items: ForecastItem[];
  /** Start with this many rows; the rest open on request. */
  limit?: number;
}) {
  useI18n();
  const { workspace, openEntry, createEntry, canEdit } = useWorkspace(),
    { bills, income } = useCash(),
    currency = workspace.company?.currency,
    [planned, setPlanned] = useState<PlannedItem | null>(null),
    [repeating, setRepeating] = useState<RecurringBill | null>(null),
    [all, setAll] = useState(!limit),
    shown = all ? items : items.slice(0, limit);
  const source = (i: ForecastItem) => {
    if (i.source === "invoice") {
      const entry = workspace.entries.find((e) => e.id === i.sourceId);
      return entry && { open: () => openEntry(entry) };
    }
    if (!canEdit) return;
    if (i.source === "planned") {
      const item = workspace.planned.find((p) => p.id === i.sourceId);
      return (
        item && {
          open: () => setPlanned(item),
          record: () => record(i, { plannedId: item.id }),
        }
      );
    }
    if (i.source === "bill") {
      const status = [...bills, ...income].find(
        (b) => b.bill.id === i.sourceId,
      );
      return (
        status && {
          open: () => setRepeating(status.bill),
          record: () => {
            const last = status.charges.at(-1);
            record(
              i,
              {
                repeatId: status.bill.id,
                repeatDate: i.scheduled,
                counterparty: status.bill.supplier,
              },
              last?.category,
              status.bill.scope,
            );
          },
        }
      );
    }
  };
  /** Opens a new transaction with what is already known. */
  const record = (
    i: ForecastItem,
    data: Record<string, unknown>,
    category = i.amount > 0 ? "Client work" : "Other",
    scope: RecurringBill["scope"] = "business",
  ) =>
    createEntry("transaction", {
      title: i.title,
      amount: i.amount,
      date: i.date < today() ? i.date : today(),
      category,
      scope,
      data: { ...data, project: i.project },
    });
  if (!items.length)
    return (
      <Empty
        title={t("No future items yet")}
        description={t(
          "Set a transaction to repeat, add unpaid invoices, or add money you expect.",
        )}
      />
    );
  return (
    <>
      <DataTable
        rows={shown}
        rowKey={(i) => i.id}
        columns={[
          {
            id: "date",
            header: t("Date"),
            cell: (i) => shortDate(i.date, "d MMM"),
          },
          {
            id: "amount",
            header: t("Amount"),
            cell: (i) =>
              `${i.amount > 0 ? "+" : "−"}${money(Math.abs(i.amount), currency)}`,
            align: "right",
            cellClassName: "right",
          },
          {
            id: "title",
            header: t("Item"),
            cell: (i) => {
              const open = source(i)?.open,
                bill =
                  i.source === "bill" &&
                  workspace.bills.find((b) => b.id === i.sourceId);
              return (
                <span className="cell-stack">
                  {open ? (
                    <button className="text-link" onClick={open}>
                      {i.title}
                    </button>
                  ) : (
                    i.title
                  )}
                  {bill && <small>{t(`Repeats ${bill.frequency}`)}</small>}
                  {i.project && (
                    <small>
                      {t("Project: {project}", { project: i.project })}
                    </small>
                  )}
                  {i.note && <small>{i.note}</small>}
                </span>
              );
            },
          },
          {
            id: "certainty",
            header: t("How sure"),
            cell: (i) => (
              <span className="category-badge">
                {t(CERTAINTY[i.certainty])}
              </span>
            ),
          },
          {
            id: "record",
            header: null,
            cell: (i) => {
              const record = source(i)?.record;
              return (
                record && (
                  <Button
                    variant="ghost"
                    aria-label={`${i.amount > 0 ? t("Mark as received") : t("Mark as paid")}: ${i.title}, ${shortDate(i.date)}`}
                    onClick={record}
                  >
                    {i.amount > 0 ? t("Mark as received") : t("Mark as paid")}
                  </Button>
                )
              );
            },
            align: "right",
            cellClassName: "right",
          },
        ]}
      />
      {shown.length < items.length && (
        <div className="table-footer">
          <Button variant="ghost" onClick={() => setAll(true)}>
            {t("Show all {count}", { count: items.length })}
          </Button>
        </div>
      )}
      {planned && (
        <PlannedForm item={planned} onClose={() => setPlanned(null)} />
      )}
      {repeating && (
        <RepeatingForm item={repeating} onClose={() => setRepeating(null)} />
      )}
    </>
  );
}

/** A one-off amount someone expects, in or out. */
export function PlannedForm({
  item,
  onClose,
}: {
  item?: PlannedItem;
  onClose: () => void;
}) {
  useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency;
  const [type, setType] = useState<string>(item?.type || "other"),
    [title, setTitle] = useState(item?.title || ""),
    [direction, setDirection] = useState(
      item && item.amount < 0 ? "out" : "in",
    ),
    [amount, setAmount] = useState(
      item ? minorToInput(Math.abs(item.amount), currency) : "",
    ),
    [date, setDate] = useState(item?.date || today()),
    [certainty, setCertainty] = useState<string>(item?.certainty || "expected"),
    [project, setProject] = useState(item?.project || "");
  const other = type === "other";
  return (
    <FormDialog
      title={item ? t("Edit expected money") : t("Add expected money")}
      submitLabel={item ? t("Save changes") : t("Add to forecast")}
      onClose={onClose}
      onSubmit={() =>
        send(
          item ? "PUT" : "POST",
          item ? `planned/${item.id}` : "planned",
          {
            type,
            title,
            amount:
              Math.abs(parseTyped(amount, currency)) *
              (other && direction === "out" ? -1 : 1),
            date,
            project,
            certainty: type === "refund" ? "possible" : certainty,
          },
          t("Forecast updated."),
        )
      }
    >
      <SegmentedControl
        label={t("Direction")}
        value={other ? direction : "in"}
        disabled={!other}
        onValueChange={setDirection}
        options={[
          { value: "in", label: t("Money in") },
          { value: "out", label: t("Money out") },
        ]}
      />
      <Field label={t("Description")}>
        <Input
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label={t("Amount ({currency})", { currency })}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label={t("Date")}>
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      <FormMore
        open={Boolean(item)}
        contains={t("Type, how sure you are, project")}
      >
        <Field label={t("What is it?")}>
          <Select
            label={t("Type of expected money")}
            value={type}
            onValueChange={setType}
            options={[
              { value: "other", label: t("Income or a cost") },
              { value: "payout", label: t("A payout, such as Stripe") },
              { value: "refund", label: t("A refund you asked for") },
            ]}
          />
        </Field>
        {type === "refund" ? (
          <p className="field-hint">
            {t(
              "A refund stays “possible” until the money arrives, so it does not change the main forecast.",
            )}
          </p>
        ) : (
          <Field label={t("How sure are you?")}>
            <Select
              label={t("How sure are you?")}
              value={certainty}
              onValueChange={setCertainty}
              options={Object.entries(CERTAINTY).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Field>
        )}
        <ProjectField value={project} onChange={setProject} />
      </FormMore>
      {item && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            send(
              "DELETE",
              `planned/${item.id}`,
              undefined,
              t("Removed from the forecast."),
            ).then(onClose, showError)
          }
        >
          {t("Remove, it is not happening")}
        </Button>
      )}
    </FormDialog>
  );
}
