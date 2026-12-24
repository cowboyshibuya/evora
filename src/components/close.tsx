import { useState } from "react";
import { addMonths, format, parseISO } from "date-fns";
import { Lock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { longDate } from "@/lib/cash-view";
import { monthClose, monthToClose, type CloseStep } from "@/lib/close";
import { RULE_TEXT } from "@/lib/spending";
import type { Entry, LoggedChange } from "@/lib/types";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { PageHeader, PanelHeading } from "./common";
import { Button } from "./ui/button";
import { Select } from "./ui/select";

const monthName = (month: string) => shortDate(`${month}-01`, "MMMM yyyy");
const SHOWN = 10;
const STEP_LINKS: Record<
  CloseStep["id"],
  { page: "cash" | "transactions" | "bills"; label: string } | null
> = {
  balance: { page: "cash", label: "Open Cash" },
  classify: { page: "transactions", label: "Open Transactions" },
  receipts: null,
  bills: { page: "bills", label: "Open Repeating" },
};

export function MonthEnd() {
  const { workspace, canEdit } = useWorkspace(),
    { ruleContext } = useCash(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    last = monthToClose(today()),
    [month, setMonth] = useState(last),
    [busy, setBusy] = useState(false);
  const close = monthClose(workspace, month, ruleContext),
    lock = workspace.locks.find((l) => l.month === month),
    changes = workspace.changes.filter((c) => c.month === month),
    open = close.steps.filter((s) => !s.done).length;
  const figures = [
    ["Opening balance", close.opening, lock?.snapshot.opening],
    ["Business income", close.income, lock?.snapshot.income],
    ["Business costs", close.expenses, lock?.snapshot.expenses],
    ["Closing balance", close.closing, lock?.snapshot.closing],
  ] as const;
  const show = (amount: number | null) =>
    amount === null ? "Not enough data" : money(amount, currency);
  return (
    <>
      <PageHeader
        title={`Month end, ${monthName(month)}`}
        actions={
          <Select
            className="compact-select"
            label="Month"
            value={month}
            onValueChange={setMonth}
            options={Array.from({ length: 24 }, (_, i) => {
              const value = format(
                addMonths(parseISO(`${last}-01`), -i),
                "yyyy-MM",
              );
              return {
                value,
                label: `${monthName(value)}${workspace.locks.some((l) => l.month === value) ? ", locked" : ""}`,
              };
            })}
          />
        }
      />
      <div className="cash-grid">
        <section className="panel" aria-label="Checklist">
          <PanelHeading title="Checklist" />
          {close.steps.map((step) => (
            <Step key={step.id} step={step} />
          ))}
          <div className="classify-row">
            <div>
              <strong>Lock the month</strong>
              <small>
                {lock
                  ? `Locked by ${lock.userName} on ${longDate(lock.lockedAt.slice(0, 10))}. Changes are still possible, and each one is recorded below.`
                  : open
                    ? `${open} ${open === 1 ? "step is" : "steps are"} still open. If you lock now, they are recorded as open.`
                    : "Later changes to this month will be recorded."}
              </small>
            </div>
            {!lock && canEdit && (
              <Button
                size="sm"
                variant={open ? "outline" : undefined}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await send(
                    "POST",
                    `locks/${month}`,
                    undefined,
                    `${monthName(month)} is locked.`,
                  ).catch(showError);
                  setBusy(false);
                }}
              >
                <Lock size={14} />
                {open ? "Lock anyway" : "Lock month"}
              </Button>
            )}
          </div>
        </section>
        <section className="panel" aria-label="Figures">
          <PanelHeading title="Figures" />
          <div className="statement-body">
            {figures.map(([label, now, then]) => (
              <div className="statement-row" key={label}>
                <span>
                  {label}
                  {lock && then !== now && (
                    <small>Was {show(then ?? null)} when locked</small>
                  )}
                </span>
                <strong>{show(now)}</strong>
              </div>
            ))}
            {lock && lock.snapshot.open.length > 0 && (
              <p className="field-hint">
                Still open when locked: {lock.snapshot.open.join(" ")}
              </p>
            )}
          </div>
        </section>
      </div>
      <section
        className="panel cash-section"
        aria-label="Broken spending rules"
      >
        <PanelHeading title="Broken spending rules" />
        {close.broken.length ? (
          close.broken.map((b) => (
            <div className="classify-row" key={`${b.rule}:${b.entry.id}`}>
              <div>
                <strong>
                  {b.entry.title}, {money(-b.entry.amount, currency)} on{" "}
                  {shortDate(b.entry.date)}
                </strong>
                <small>
                  {RULE_TEXT[b.rule](ruleContext.rules, ruleContext.currency)}.{" "}
                  {b.reason}
                </small>
              </div>
            </div>
          ))
        ) : (
          <p className="panel-note">None found in this month’s records.</p>
        )}
      </section>
      {lock && (
        <section
          className="panel cash-section"
          aria-label="Changes since the month was locked"
        >
          <PanelHeading title="Changes since the month was locked" />
          {changes.length ? (
            changes.map((c) => (
              <div className="classify-row" key={c.id}>
                <div>
                  <strong>
                    {c.title} was {c.action}
                  </strong>
                  <small>
                    By {c.userName} on {longDate(c.changedAt.slice(0, 10))}.{" "}
                    {differences(c, currency)}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <p className="panel-note">No changes.</p>
          )}
        </section>
      )}
    </>
  );
}

const FIELD_NAMES: Record<string, string> = {
  title: "Description",
  date: "Date",
  amount: "Amount",
  category: "Category",
  scope: "Counts as",
  status: "Status",
  accountId: "Bank account",
  vat: "VAT",
  receiptId: "Receipt",
  noReceipt: "No receipt needed",
  optional: "Optional purchase",
};
function differences({ before, after }: LoggedChange, currency?: string) {
  const value = (key: string, record: Record<string, unknown> | null) => {
    const v = record?.[key];
    return v === null || v === undefined
      ? "empty"
      : key === "amount" || key === "vat"
        ? money(Number(v), currency)
        : key === "accountId" || key === "receiptId"
          ? "set"
          : String(v);
  };
  const keys = Object.keys(before ?? after ?? {}).filter(
    (k) =>
      JSON.stringify(before?.[k] ?? null) !==
      JSON.stringify(after?.[k] ?? null),
  );
  if (!before || !after)
    return `Amount: ${value("amount", before ?? after)}, dated ${value("date", before ?? after)}.`;
  return keys
    .map((k) =>
      k === "accountId" || k === "receiptId"
        ? `${FIELD_NAMES[k]} changed.`
        : `${FIELD_NAMES[k]}: ${value(k, before)} to ${value(k, after)}.`,
    )
    .join(" ");
}

function Step({ step }: { step: CloseStep }) {
  const link = STEP_LINKS[step.id],
    [shown, setShown] = useState(SHOWN);
  return (
    <>
      <div className="classify-row">
        <div>
          <strong>{step.title}</strong>
          <small>{step.done ? "Done" : "To do"}</small>
          {step.notes.map((note) => (
            <small key={note}>{note}</small>
          ))}
        </div>
        {link && !step.done && (
          <Link className="text-link" to="/$page" params={{ page: link.page }}>
            {link.label}
          </Link>
        )}
      </div>
      {step.id === "receipts" &&
        step.entries
          .slice(0, shown)
          .map((e) => <ReceiptRow key={e.id} entry={e} />)}
      {step.id === "receipts" && step.entries.length > shown && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShown(shown + SHOWN)}
        >
          Show more
        </Button>
      )}
    </>
  );
}

function ReceiptRow({ entry }: { entry: Entry }) {
  const { workspace, canEdit } = useWorkspace(),
    send = useCompanyApi(),
    documents = workspace.entries.filter((e) => e.kind === "document"),
    name = `${entry.title}, ${money(-entry.amount, workspace.company?.currency)} on ${shortDate(entry.date)}`;
  return (
    <div className="classify-row">
      <div>{name}</div>
      {canEdit && (
        <Select
          label={`Receipt for ${name}`}
          value="choose"
          onValueChange={(value) =>
            value !== "choose" &&
            send(
              "PUT",
              `receipts/${entry.id}`,
              value === "none"
                ? { documentId: null, notNeeded: true }
                : { documentId: value, notNeeded: false },
              "Saved.",
            ).catch(showError)
          }
          options={[
            { value: "choose", label: "Choose a receipt" },
            { value: "none", label: "No receipt needed" },
            ...documents.map((d) => ({ value: d.id, label: d.title })),
          ]}
        />
      )}
    </div>
  );
}
