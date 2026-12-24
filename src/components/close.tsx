import { t, useI18n, plural } from "@/lib/i18n/react";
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
  const { locale } = useI18n(),
    { workspace, canEdit } = useWorkspace(),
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
    [t("Opening balance"), close.opening, lock?.snapshot.opening],
    [t("Business income"), close.income, lock?.snapshot.income],
    [t("Business costs"), close.expenses, lock?.snapshot.expenses],
    [t("Closing balance"), close.closing, lock?.snapshot.closing],
  ] as const;
  const show = (amount: number | null) =>
    amount === null ? t("Not enough data") : money(amount, currency);
  return (
    <>
      <PageHeader
        title={t("Month end, {value}", { value: monthName(month) })}
        actions={
          <Select
            className="compact-select"
            label={t("Month")}
            value={month}
            onValueChange={setMonth}
            options={Array.from({ length: 24 }, (_, i) => {
              const value = format(
                addMonths(parseISO(`${last}-01`), -i),
                "yyyy-MM",
              );
              return {
                value,
                label: `${monthName(value)}${workspace.locks.some((l) => l.month === value) ? t(", locked") : ""}`,
              };
            })}
          />
        }
      />
      <div className="cash-grid">
        <section className="panel" aria-label={t("Checklist")}>
          <PanelHeading title={t("Checklist")} />
          {close.steps.map((step) => (
            <Step key={step.id} step={step} />
          ))}
          <div className="classify-row">
            <div>
              <strong>{t("Lock the month")}</strong>
              <small>
                {lock
                  ? t(
                      "Locked by {userName} on {date}. Changes are still possible, and each one is recorded below.",
                      {
                        userName: lock.userName,
                        date: longDate(lock.lockedAt.slice(0, 10)),
                      },
                    )
                  : open
                    ? plural(
                        open,
                        "{count} step is still open. If you lock now, it is recorded as open.",
                        "{count} steps are still open. If you lock now, they are recorded as open.",
                      )
                    : t("Later changes to this month will be recorded.")}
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
                    t("{value} is locked.", { value: monthName(month) }),
                  ).catch(showError);
                  setBusy(false);
                }}
              >
                <Lock size={14} />
                {open ? t("Lock anyway") : t("Lock month")}
              </Button>
            )}
          </div>
        </section>
        <section className="panel" aria-label={t("Figures")}>
          <PanelHeading title={t("Figures")} />
          <div className="statement-body">
            {figures.map(([label, now, then]) => (
              <div className="statement-row" key={label}>
                <span>
                  {label}
                  {lock && then !== now && (
                    <small>
                      {t("Was {value} when locked", {
                        value: show(then ?? null),
                      })}
                    </small>
                  )}
                </span>
                <strong>{show(now)}</strong>
              </div>
            ))}
            {lock && lock.snapshot.open.length > 0 && (
              <p className="field-hint">
                {t("Still open when locked: {value}", {
                  value: lock.snapshot.open
                    .map((step) =>
                      locale === "en" ? step : t(step.split(":")[0]),
                    )
                    .join(locale === "en" ? " " : ", "),
                })}
              </p>
            )}
          </div>
        </section>
      </div>
      <section
        className="panel cash-section"
        aria-label={t("Broken spending rules")}
      >
        <PanelHeading title={t("Broken spending rules")} />
        {close.broken.length ? (
          close.broken.map((b) => (
            <div className="classify-row" key={`${b.rule}:${b.entry.id}`}>
              <div>
                <strong>
                  {t("{title}, {amount} on {date}", {
                    title: b.entry.title,
                    amount: money(-b.entry.amount, currency),
                    date: shortDate(b.entry.date),
                  })}
                </strong>
                <small>
                  {RULE_TEXT[b.rule](ruleContext.rules, ruleContext.currency)}.{" "}
                  {b.reason}
                </small>
              </div>
            </div>
          ))
        ) : (
          <p className="panel-note">
            {t("None found in this month’s records.")}
          </p>
        )}
      </section>
      {lock && (
        <section
          className="panel cash-section"
          aria-label={t("Changes since the month was locked")}
        >
          <PanelHeading title={t("Changes since the month was locked")} />
          {changes.length ? (
            changes.map((c) => (
              <div className="classify-row" key={c.id}>
                <div>
                  <strong>
                    {t(`{title} was ${c.action}`, { title: c.title })}
                  </strong>
                  <small>
                    {t("By {userName} on {date}. {value}", {
                      userName: c.userName,
                      date: longDate(c.changedAt.slice(0, 10)),
                      value: differences(c, currency),
                    })}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <p className="panel-note">{t("No changes.")}</p>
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
      ? t("empty")
      : key === "amount" || key === "vat"
        ? money(Number(v), currency)
        : key === "accountId" || key === "receiptId"
          ? t("set")
          : t(String(v));
  };
  const keys = Object.keys(before ?? after ?? {}).filter(
    (k) =>
      JSON.stringify(before?.[k] ?? null) !==
      JSON.stringify(after?.[k] ?? null),
  );
  if (!before || !after)
    return t("Amount: {amount}, dated {date}.", {
      amount: value("amount", before ?? after),
      date: value("date", before ?? after),
    });
  return keys
    .map((k) =>
      k === "accountId" || k === "receiptId"
        ? t("{field} changed.", { field: t(FIELD_NAMES[k]) })
        : t("{field}: {from} to {to}.", {
            field: t(FIELD_NAMES[k]),
            from: value(k, before),
            to: value(k, after),
          }),
    )
    .join(" ");
}

function Step({ step }: { step: CloseStep }) {
  useI18n();
  const link = STEP_LINKS[step.id],
    [shown, setShown] = useState(SHOWN);
  return (
    <>
      <div className="classify-row">
        <div>
          <strong>{step.title}</strong>
          <small>{step.done ? t("Done") : t("To do")}</small>
          {step.notes.map((note) => (
            <small key={note}>{note}</small>
          ))}
        </div>
        {link && !step.done && (
          <Link className="text-link" to="/$page" params={{ page: link.page }}>
            {t(link.label)}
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
          {t("Show more")}
        </Button>
      )}
    </>
  );
}

function ReceiptRow({ entry }: { entry: Entry }) {
  useI18n();
  const { workspace, canEdit } = useWorkspace(),
    send = useCompanyApi(),
    documents = workspace.entries.filter((e) => e.kind === "document"),
    name = t("{title}, {amount} on {date}", {
      title: entry.title,
      amount: money(-entry.amount, workspace.company?.currency),
      date: shortDate(entry.date),
    });
  return (
    <div className="classify-row">
      <div>{name}</div>
      {canEdit && (
        <Select
          label={t("Receipt for {name}", { name })}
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
            { value: "choose", label: t("Choose a receipt") },
            { value: "none", label: t("No receipt needed") },
            ...documents.map((d) => ({ value: d.id, label: d.title })),
          ]}
        />
      )}
    </div>
  );
}
