import { errorMessage } from "@/lib/i18n";
import { t, useI18n } from "@/lib/i18n/react";
import {
  FREQUENCIES,
  FREQUENCY_NOUNS,
  TRANSACTION_CATEGORIES,
  METHOD_OPTIONS,
  SCOPE_OPTIONS,
} from "@/lib/transaction-options";
import { profileDefaults } from "@/lib/profiles";
import { PartyAvatar } from "./common";
import { CompanyProfileField, WebsiteField } from "./company-profile-field";
import { calculateInvoiceTotals } from "@/lib/invoices";
import { useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { FormMore } from "./ui/form-more";
import { Field, Input, Textarea } from "./ui/input";
import { SegmentedControl } from "./ui/segmented-control";
import { Select } from "./ui/select";
import { useWorkspace } from "@/lib/workspace-context";
import { money, shortDate, today } from "@/lib/utils";
import { minorToInput, parseTyped } from "@/lib/money";
import { supplierName } from "@/lib/classification";
import { repeatFrom } from "@/lib/recurring";
import { useCash } from "@/hooks/use-cash";
import { ProjectField } from "./project-field";
import type {
  Entry,
  EntryInput,
  Frequency,
  InvoiceLine,
  Kind,
  Scope,
} from "@/lib/types";

const titles: Record<Kind, string> = {
  transaction: "transaction",
  invoice: "invoice",
  event: "reminder",
  note: "note",
  contact: "contact",
  document: "document",
};
export function RecordEditor({
  kind,
  entry,
  defaults,
  onClose,
}: {
  kind: Kind;
  entry?: Entry;
  defaults?: Partial<EntryInput>;
  onClose: () => void;
}) {
  useI18n();
  const { workspace, saveEntry, refreshLogo, canEdit, offerRule } =
      useWorkspace(),
    currency = workspace.company?.currency;
  const initial = {
    title: "",
    date: today(),
    amount: 0,
    category:
      kind === "event"
        ? "Accounting"
        : kind === "transaction"
          ? "Client work"
          : kind === "note"
            ? "General"
            : kind === "contact"
              ? "Client"
              : kind === "document"
                ? "Company"
                : "Services",
    status:
      kind === "event"
        ? "pending"
        : kind === "invoice"
          ? "draft"
          : kind === "transaction"
            ? "completed"
            : "active",
    data: {},
    ...defaults,
    ...entry,
  };
  const [title, setTitle] = useState(initial.title),
    [date, setDate] = useState(initial.date),
    [category, setCategory] = useState(initial.category),
    [status, setStatus] = useState(initial.status);
  const [amount, setAmount] = useState(
      initial.amount ? minorToInput(Math.abs(initial.amount), currency) : "",
    ),
    [direction, setDirection] = useState(
      initial.amount < 0 ? "expense" : "income",
    );
  const [data, setData] = useState<Record<string, unknown>>({
    issuedDate: today(),
    direction: "receivable",
    taxRate: 21,
    recurrence: "none",
    time: "09:00",
    number: `INV-${new Date().getFullYear()}-${String(Math.max(0, ...workspace.entries.filter((e) => e.kind === "invoice").map((e) => Number(String(e.data.number).split("-").at(-1)) || 0)) + 1).padStart(3, "0")}`,
    ...initial.data,
    profileId: workspace.entries.some(
      (profile) =>
        profile.kind === "contact" && profile.id === initial.data.profileId,
    )
      ? initial.data.profileId
      : undefined,
  });
  const [lines, setLines] = useState<InvoiceLine[]>(
    (initial.data.lines as InvoiceLine[]) || [
      { description: "", quantity: 1, unitPrice: 0 },
    ],
  );
  const [scope, setScope] = useState<Scope>(
      entry?.scope ?? defaults?.scope ?? "business",
    ),
    [accountId, setAccountId] = useState(
      entry ? entry.accountId : (workspace.accounts[0]?.id ?? null),
    );
  // The repeating item this transaction already belongs to, if any.
  const { bills, income } = useCash(),
    repeating = [...bills, ...income].find(
      (b) =>
        b.bill.id === initial.data.repeatId ||
        b.charges.some((e) => e.id === entry?.id),
    )?.bill,
    [frequency, setFrequency] = useState<Frequency | "none">(
      repeating?.frequency ?? "none",
    ),
    [endDate, setEndDate] = useState(repeating?.endDate ?? "");
  const [vat, setVat] = useState(
      typeof initial.data.vat === "number"
        ? minorToInput(initial.data.vat, currency)
        : "",
    ),
    documents = workspace.entries.filter((e) => e.kind === "document"),
    locked =
      ["transaction", "invoice"].includes(kind) &&
      workspace.locks.find((l) =>
        [entry?.date.slice(0, 7), date.slice(0, 7)].includes(l.month),
      );
  const [saveProfile, setSaveProfile] = useState(false);
  const [findingLogo, setFindingLogo] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const seenTransactionTitles = new Set<string>();
  const previousTransactions = workspace.entries.filter((record) => {
    if (
      record.kind !== "transaction" ||
      record.data.invoiceId ||
      record.id === entry?.id ||
      (record.amount < 0 ? "expense" : "income") !== direction ||
      seenTransactionTitles.has(record.title)
    )
      return false;
    seenTransactionTitles.add(record.title);
    return true;
  });
  const put = (key: string, value: unknown) =>
    setData((current) => ({ ...current, [key]: value }));
  const {
    subtotal,
    tax,
    total: invoiceTotal,
  } = calculateInvoiceTotals(lines, Number(data.taxRate || 0));
  const changeLine = (
    index: number,
    field: keyof InvoiceLine,
    value: string | number,
  ) =>
    setLines((current) =>
      current.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const total =
        kind === "invoice"
          ? invoiceTotal
          : kind === "transaction"
            ? Math.abs(parseTyped(amount, currency)) *
              (direction === "expense" ? -1 : 1)
            : 0;
      await saveEntry(
        {
          kind,
          title,
          date,
          amount: total,
          category,
          status,
          ...(kind === "transaction" ? { scope, accountId } : {}),
          ...(kind === "transaction" &&
          (frequency !== (repeating?.frequency ?? "none") ||
            endDate !== (repeating?.endDate ?? ""))
            ? {
                repeat: {
                  id: repeating?.id ?? null,
                  frequency: scope === "transfer" ? "none" : frequency,
                  endDate:
                    (frequency !== "none" && scope !== "transfer" && endDate) ||
                    null,
                },
              }
            : {}),
          data: {
            ...data,
            ...(["transaction", "invoice"].includes(kind)
              ? {
                  saveProfile,
                  website: saveProfile ? data.website : undefined,
                }
              : {}),
            ...(kind === "transaction"
              ? {
                  vat:
                    scope === "business" && vat.trim()
                      ? parseTyped(vat, currency)
                      : null,
                }
              : {}),
            ...(kind === "invoice" ? { lines } : {}),
          },
        },
        entry?.id,
      );
      onClose();
      if (
        kind === "transaction" &&
        entry &&
        (entry.scope !== scope || entry.category !== category)
      )
        offerRule({ supplier: supplierName({ title, data }), scope, category });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`${entry ? "Edit" : "New"} ${titles[kind]}`)}
      description={
        kind === "invoice"
          ? t("A clear invoice, ready to send to your client.")
          : kind === "note"
            ? t("A little space for the things worth keeping.")
            : t("Keep your company’s {value0} in one place.", {
                value0: titles[kind],
              })
      }
      size={kind === "invoice" ? "wide" : kind === "note" ? "note" : "default"}
    >
      <form onSubmit={submit}>
        <div className="dialog-body">
          <fieldset
            className="dialog-fields"
            disabled={busy || !canEdit || Boolean(entry?.data.invoiceId)}
          >
            {kind === "transaction" && (
              <SegmentedControl
                label={t("Direction")}
                value={direction}
                onValueChange={(value) => {
                  setDirection(value);
                  if (!entry)
                    setCategory(
                      value === "income" ? "Client work" : "Software",
                    );
                }}
                options={[
                  { value: "income", label: t("Money in") },
                  { value: "expense", label: t("Money out") },
                ]}
              />
            )}
            {kind === "invoice" && (
              <SegmentedControl
                label={t("Invoice type")}
                value={String(data.direction)}
                onValueChange={(value) => {
                  put("direction", value);
                  setCategory(
                    value === "payable" ? "Professional services" : "Services",
                  );
                }}
                options={[
                  { value: "receivable", label: t("Sales invoice") },
                  { value: "payable", label: t("Supplier bill") },
                ]}
              />
            )}
            <Field
              label={
                kind === "contact"
                  ? t("Company or contact name")
                  : kind === "invoice"
                    ? t("Invoice description")
                    : t("Title")
              }
            >
              <Input
                required
                autoFocus
                maxLength={240}
                placeholder={
                  kind === "note"
                    ? t("Give your note a title")
                    : kind === "invoice"
                      ? t("e.g. Website design & development")
                      : kind === "event"
                        ? t("e.g. Prepare annual financial statements")
                        : kind === "transaction"
                          ? t("e.g. Monthly design retainer")
                          : t("e.g. Acme Studio")
                }
                value={title}
                list={
                  kind === "transaction" ? "previous-transactions" : undefined
                }
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (kind !== "transaction" || entry) return;
                  const previous = previousTransactions.find(
                    (record) => record.title === e.target.value,
                  );
                  if (!previous) return;
                  setAmount(minorToInput(Math.abs(previous.amount), currency));
                  setCategory(previous.category);
                  setData((current) => ({
                    ...current,
                    counterparty: previous.data.counterparty || "",
                    method: previous.data.method || "Bank transfer",
                    profileId: workspace.entries.some(
                      (profile) =>
                        profile.kind === "contact" &&
                        profile.id === previous.data.profileId,
                    )
                      ? previous.data.profileId
                      : undefined,
                  }));
                  setSaveProfile(false);
                }}
              />
            </Field>
            {locked && (
              <p className="field-hint" role="status">
                {t(
                  "{date} is locked. This change will be recorded on the Month end page.",
                  { date: shortDate(`${locked.month}-01`, "MMMM yyyy") },
                )}
              </p>
            )}
            {kind === "transaction" && (
              <>
                <datalist id="previous-transactions">
                  {previousTransactions.map((record) => (
                    <option key={record.id} value={record.title}>
                      {String(record.data.counterparty || record.category)}
                    </option>
                  ))}
                </datalist>
                <CompanyProfileField
                  label={t("Client or supplier")}
                  value={String(data.counterparty || "")}
                  saveProfile={saveProfile}
                  onSaveProfileChange={setSaveProfile}
                  website={String(data.website || "")}
                  onWebsiteChange={(value) => put("website", value)}
                  onChange={(value) =>
                    setData((current) => ({
                      ...current,
                      counterparty: value,
                      profileId: undefined,
                    }))
                  }
                  onSelect={(profile) => {
                    const defaults = profileDefaults(profile);
                    if (defaults.category) setCategory(defaults.category);
                    setData((current) => ({
                      ...current,
                      counterparty: profile.title,
                      profileId: profile.id,
                      ...(defaults.method ? { method: defaults.method } : {}),
                    }));
                  }}
                />
                <div className="form-grid">
                  <Field
                    label={t("Amount ({value0})", {
                      value0: workspace.company?.currency,
                    })}
                  >
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </Field>
                  <Field label={t("Transaction date")}>
                    <Input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label={t("Category")}>
                  <Select
                    label={t("Transaction category")}
                    value={category}
                    onValueChange={setCategory}
                    options={TRANSACTION_CATEGORIES}
                  />
                </Field>
                <FormMore
                  open={Boolean(entry)}
                  contains={t("Payment method, repeats, VAT, receipt, notes")}
                >
                  <div className="form-grid">
                    <Field label={t("Payment method")}>
                      <Select
                        label={t("Payment method")}
                        value={String(data.method || "Bank transfer")}
                        onValueChange={(v) => put("method", v)}
                        options={METHOD_OPTIONS}
                      />
                    </Field>
                    {workspace.accounts.length > 0 && (
                      <Field label={t("Bank account")}>
                        <Select
                          label={t("Bank account")}
                          value={accountId || "none"}
                          onValueChange={(value) =>
                            setAccountId(value === "none" ? null : value)
                          }
                          options={[
                            ...workspace.accounts.map((a) => ({
                              value: a.id,
                              label: a.name,
                            })),
                            {
                              value: "none",
                              label: t("Not from a bank account"),
                            },
                          ]}
                        />
                      </Field>
                    )}
                  </div>
                  <div className="form-grid">
                    <Field label={t("Counts as")}>
                      <Select
                        label={t("Counts as")}
                        value={scope}
                        onValueChange={(value) => setScope(value as Scope)}
                        options={SCOPE_OPTIONS}
                      />
                    </Field>
                    {scope !== "transfer" && !data.invoiceId && (
                      <Field label={t("Repeats")}>
                        <Select
                          label={t("Repeats")}
                          value={frequency}
                          onValueChange={(value) =>
                            setFrequency(value as Frequency | "none")
                          }
                          options={[
                            { value: "none", label: t("Does not repeat") },
                            ...FREQUENCIES.map((value) => ({
                              value,
                              label: t(`Every ${FREQUENCY_NOUNS[value]}`),
                            })),
                          ]}
                        />
                      </Field>
                    )}
                  </div>
                  {scope !== "transfer" && !data.invoiceId && (
                    <>
                      {frequency !== "none" && (
                        <Field label={t("Last date (optional)")}>
                          <Input
                            type="date"
                            min={date}
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                          />
                        </Field>
                      )}
                      {(frequency !== "none" || repeating) && (
                        <p className="field-hint" role="status">
                          {frequency === "none"
                            ? t(
                                "This stops the future payments. Past ones stay.",
                              )
                            : t(
                                "{value} Evora does not record a payment until you import or add it.",
                                {
                                  value:
                                    repeating?.frequency === frequency
                                      ? t(
                                          "Future payments are in Upcoming. Change their amount in Repeating.",
                                        )
                                      : t(
                                          "Next on {date}. It will show in Upcoming and the forecast.",
                                          {
                                            date: shortDate(
                                              repeatFrom(
                                                date || today(),
                                                frequency,
                                                today(),
                                              ).nextDate,
                                            ),
                                          },
                                        ),
                                },
                              )}
                        </p>
                      )}
                    </>
                  )}
                  {!data.invoiceId && (
                    <ProjectField
                      value={String(data.project || "")}
                      onChange={(value) => put("project", value)}
                    />
                  )}
                  {scope === "business" && !data.invoiceId && (
                    <div className="form-grid">
                      <Field
                        label={t("VAT in this amount ({currency})", {
                          currency,
                        })}
                        hint={t(
                          "Leave empty if you do not know. Enter 0 if there is none.",
                        )}
                      >
                        <Input
                          inputMode="decimal"
                          value={vat}
                          onChange={(e) => setVat(e.target.value)}
                        />
                      </Field>
                      <Field label={t("Receipt")}>
                        <Select
                          label={t("Receipt")}
                          value={
                            documents.some((d) => d.id === data.receiptId)
                              ? String(data.receiptId)
                              : data.noReceipt === true
                                ? "not-needed"
                                : "none"
                          }
                          onValueChange={(value) =>
                            setData((current) => ({
                              ...current,
                              receiptId:
                                value === "none" || value === "not-needed"
                                  ? null
                                  : value,
                              noReceipt: value === "not-needed",
                            }))
                          }
                          options={[
                            { value: "none", label: t("None attached") },
                            { value: "not-needed", label: t("Not needed") },
                            ...documents.map((d) => ({
                              value: d.id,
                              label: d.title,
                            })),
                          ]}
                        />
                      </Field>
                    </div>
                  )}
                  {direction === "expense" && scope === "business" && (
                    <label className="checkbox-label">
                      <Checkbox
                        checked={data.optional === true}
                        onCheckedChange={(value) =>
                          put("optional", value === true)
                        }
                      />
                      {t("Optional purchase, it could have waited")}
                    </label>
                  )}
                  <NotesField
                    label={t("Notes")}
                    rows={3}
                    value={String(data.notes || "")}
                    onValueChange={(value) => put("notes", value)}
                    placeholder={t("Add a reference or a little context…")}
                  />
                </FormMore>
              </>
            )}
            {kind === "invoice" && (
              <>
                <div className="form-grid">
                  <CompanyProfileField
                    label={
                      data.direction === "payable"
                        ? t("Supplier name")
                        : t("Client name")
                    }
                    required
                    value={String(data.client || "")}
                    saveProfile={saveProfile}
                    onSaveProfileChange={setSaveProfile}
                    website={String(data.website || "")}
                    onWebsiteChange={(value) => put("website", value)}
                    onChange={(value) =>
                      setData((current) => ({
                        ...current,
                        client: value,
                        profileId: undefined,
                      }))
                    }
                    onSelect={(profile) =>
                      setData((current) => ({
                        ...current,
                        client: profile.title,
                        clientEmail: String(profile.data.email || ""),
                        profileId: profile.id,
                      }))
                    }
                  />
                  <Field
                    label={
                      data.direction === "payable"
                        ? t("Supplier email")
                        : t("Client email")
                    }
                  >
                    <Input
                      type="email"
                      required
                      value={String(data.clientEmail || "")}
                      onChange={(e) => put("clientEmail", e.target.value)}
                      placeholder={t("accounts@acme.com")}
                    />
                  </Field>
                </div>
                <div className="form-grid three">
                  <Field label={t("Invoice number")}>
                    <Input
                      required
                      value={String(data.number)}
                      onChange={(e) => put("number", e.target.value)}
                    />
                  </Field>
                  <Field label={t("Issue date")}>
                    <Input
                      type="date"
                      required
                      value={String(data.issuedDate)}
                      onChange={(e) => put("issuedDate", e.target.value)}
                    />
                  </Field>
                  <Field label={t("Due date")}>
                    <Input
                      type="date"
                      required
                      value={date}
                      min={String(data.issuedDate)}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="line-items">
                  <div className="line-labels">
                    <span>{t("Description")}</span>
                    <span>{t("Qty")}</span>
                    <span>{t("Unit price")}</span>
                    <span />
                  </div>
                  {lines.map((line, i) => (
                    <div className="line-item" key={i}>
                      <Input
                        required
                        aria-label={t("Line {value0} description", {
                          value0: i + 1,
                        })}
                        value={line.description}
                        placeholder={t("Service or product")}
                        onChange={(e) =>
                          changeLine(i, "description", e.target.value)
                        }
                      />
                      <Input
                        required
                        aria-label={t("Line {value0} quantity", {
                          value0: i + 1,
                        })}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.quantity}
                        onChange={(e) =>
                          changeLine(i, "quantity", Number(e.target.value))
                        }
                      />
                      <Input
                        required
                        aria-label={t("Line {value0} unit price", {
                          value0: i + 1,
                        })}
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitPrice / 100}
                        onChange={(e) =>
                          changeLine(
                            i,
                            "unitPrice",
                            Math.round(Number(e.target.value) * 100),
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("Remove line {value0}", {
                          value0: i + 1,
                        })}
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((current) =>
                            current.filter((_, n) => i !== n),
                          )
                        }
                      >
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setLines((l) => [
                        ...l,
                        { description: "", quantity: 1, unitPrice: 0 },
                      ])
                    }
                  >
                    <Plus size={15} />
                    {t("Add line item")}
                  </Button>
                </div>
                <div className="invoice-editor-total">
                  <Field label={t("VAT rate (%)")}>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={Number(data.taxRate)}
                      onChange={(e) => put("taxRate", Number(e.target.value))}
                    />
                  </Field>
                  <div>
                    <p>
                      <span>{t("Subtotal")}</span>
                      {money(subtotal, workspace.company?.currency)}
                    </p>
                    <p>
                      <span>{t("VAT")}</span>
                      {money(tax, workspace.company?.currency)}
                    </p>
                    <strong>
                      <span>{t("Total")}</span>
                      {money(invoiceTotal, workspace.company?.currency)}
                    </strong>
                  </div>
                </div>
                {data.direction === "payable" && (
                  <Field label={t("Expense category")}>
                    <Select
                      label={t("Bill expense category")}
                      value={category}
                      onValueChange={setCategory}
                      options={TRANSACTION_CATEGORIES.filter(
                        (c) => !["Client work", "Sales"].includes(c),
                      )}
                    />
                  </Field>
                )}
                <FormMore
                  open={Boolean(entry)}
                  contains={t("Project, payment details, notes, status")}
                >
                  <ProjectField
                    value={String(data.project || "")}
                    onChange={(value) => put("project", value)}
                  />
                  <Field
                    label={t("Expected payment date (optional)")}
                    hint={t("The forecast uses this instead of the due date.")}
                  >
                    <Input
                      type="date"
                      value={String(data.expectedDate || "")}
                      onChange={(e) => put("expectedDate", e.target.value)}
                    />
                  </Field>
                  <Field label={t("Payment details")}>
                    <Input
                      value={String(data.paymentDetails || "")}
                      onChange={(e) => put("paymentDetails", e.target.value)}
                      placeholder={t(
                        "IBAN, payment reference, or instructions",
                      )}
                    />
                  </Field>
                  <NotesField
                    label={t("Notes for your client")}
                    rows={2}
                    value={String(data.notes || "")}
                    onValueChange={(value) => put("notes", value)}
                    placeholder={t("Thank you for your trust.")}
                  />
                  <Field label={t("Status")}>
                    <Select
                      label={t("Invoice status")}
                      value={status}
                      onValueChange={setStatus}
                      options={[
                        { value: "draft", label: t("Draft") },
                        { value: "sent", label: t("Sent · awaiting payment") },
                      ]}
                    />
                  </Field>
                </FormMore>
              </>
            )}
            {kind === "event" && (
              <>
                <div className="form-grid">
                  <Field label={t("Due date")}>
                    <Input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                  <Field label={t("Time")}>
                    <Input
                      type="time"
                      value={String(data.time)}
                      onChange={(e) => put("time", e.target.value)}
                    />
                  </Field>
                </div>
                <FormMore
                  open={Boolean(entry)}
                  contains={t("Category, repeat, details, status")}
                >
                  <div className="form-grid">
                    <Field label={t("Category")}>
                      <Select
                        label={t("Reminder category")}
                        value={category}
                        onValueChange={setCategory}
                        options={[
                          "Accounting",
                          "Tax",
                          t("Annual balance"),
                          "Payroll",
                          "Renewal",
                          "Meeting",
                          "Other",
                        ]}
                      />
                    </Field>
                    <Field label={t("Repeat")}>
                      <Select
                        label={t("Repeat reminder")}
                        value={String(data.recurrence)}
                        onValueChange={(v) => put("recurrence", v)}
                        options={[
                          { value: "none", label: t("Does not repeat") },
                          { value: "monthly", label: t("Every month") },
                          { value: "yearly", label: t("Every year") },
                        ]}
                      />
                    </Field>
                  </div>
                  <Field label={t("Details")}>
                    <Textarea
                      rows={4}
                      placeholder={t("What needs to be prepared?")}
                      value={String(data.description || "")}
                      onChange={(e) => put("description", e.target.value)}
                    />
                  </Field>
                  <Field label={t("Status")}>
                    <Select
                      label={t("Reminder status")}
                      value={status}
                      onValueChange={setStatus}
                      options={[
                        { value: "pending", label: t("To do") },
                        { value: "done", label: t("Done") },
                      ]}
                    />
                  </Field>
                </FormMore>
              </>
            )}
            {kind === "note" && (
              <>
                <Textarea
                  className="note-editor"
                  aria-label={t("Note content")}
                  rows={12}
                  value={String(data.content || "")}
                  onChange={(e) => put("content", e.target.value)}
                  placeholder={t("Start writing. Everything has a place here…")}
                />
                <FormMore open={Boolean(entry)} contains={t("Collection, pin")}>
                  <div className="form-grid">
                    <Field label={t("Collection")}>
                      <Input
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        list="note-categories"
                      />
                      <datalist id="note-categories">
                        {[
                          "General",
                          "Planning",
                          "Finance",
                          "Ideas",
                          "Team",
                        ].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </datalist>
                    </Field>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={Boolean(data.pinned)}
                        onChange={(e) => put("pinned", e.target.checked)}
                      />
                      {t("Pin this note")}
                    </label>
                  </div>
                </FormMore>
              </>
            )}
            {kind === "contact" && (
              <>
                <div className="form-grid">
                  <Field label={t("Relationship")}>
                    <Select
                      label={t("Relationship")}
                      value={category}
                      onValueChange={setCategory}
                      options={[
                        "Client",
                        "Supplier",
                        "Partner",
                        "Accountant",
                        "Other",
                      ]}
                    />
                  </Field>
                  <Field label={t("Email")}>
                    <Input
                      type="email"
                      value={String(data.email || "")}
                      onChange={(e) => put("email", e.target.value)}
                      placeholder={t("hello@company.com")}
                    />
                  </Field>
                </div>
                <WebsiteField
                  value={String(data.website || "")}
                  onChange={(value) => put("website", value)}
                />
                {entry && Boolean(initial.data.website) && (
                  <div className="website-logo">
                    <PartyAvatar name={entry.title} profileId={entry.id} />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        findingLogo || data.website !== initial.data.website
                      }
                      onClick={async () => {
                        setFindingLogo(true);
                        await refreshLogo(entry.id);
                        setFindingLogo(false);
                      }}
                    >
                      {findingLogo ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <RefreshCw size={15} />
                      )}
                      {t("Refresh logo")}
                    </Button>
                  </div>
                )}
                <FormMore
                  open={Boolean(entry)}
                  contains={t("Contact person, address, VAT, defaults, notes")}
                >
                  <div className="form-grid">
                    <Field label={t("Contact person")}>
                      <Input
                        value={String(data.person || "")}
                        onChange={(e) => put("person", e.target.value)}
                        placeholder={t("Alex Morgan")}
                      />
                    </Field>
                    <Field label={t("Phone")}>
                      <Input
                        type="tel"
                        value={String(data.phone || "")}
                        onChange={(e) => put("phone", e.target.value)}
                        placeholder="+32 470 12 34 56"
                      />
                    </Field>
                  </div>
                  <Field label={t("Address")}>
                    <Textarea
                      rows={3}
                      value={String(data.address || "")}
                      onChange={(e) => put("address", e.target.value)}
                    />
                  </Field>
                  <Field label={t("VAT or tax number")}>
                    <Input
                      maxLength={80}
                      value={String(data.taxId || "")}
                      onChange={(e) => put("taxId", e.target.value)}
                    />
                  </Field>
                  <div className="form-grid">
                    <Field label={t("Default transaction category")}>
                      <Select
                        label={t("Default transaction category")}
                        value={String(data.transactionCategory || "Other")}
                        onValueChange={(value) =>
                          put("transactionCategory", value)
                        }
                        options={[...TRANSACTION_CATEGORIES]}
                      />
                    </Field>
                    <Field label={t("Default payment method")}>
                      <Select
                        label={t("Default payment method")}
                        value={String(data.method || "Bank transfer")}
                        onValueChange={(value) => put("method", value)}
                        options={METHOD_OPTIONS}
                      />
                    </Field>
                  </div>
                  <NotesField
                    label={t("Notes")}
                    rows={3}
                    value={String(data.notes || "")}
                    onValueChange={(value) => put("notes", value)}
                  />
                </FormMore>
              </>
            )}
            {kind === "document" && (
              <Field label={t("Folder")}>
                <Select
                  label={t("Document folder")}
                  value={category}
                  onValueChange={setCategory}
                  options={[
                    "Company",
                    "Finance",
                    "Contracts",
                    "Receipts",
                    "Other",
                  ]}
                />
              </Field>
            )}
            {error && (
              <p className="form-error" role="alert">
                {errorMessage(error)}
              </p>
            )}
          </fieldset>
        </div>
        <div className="dialog-footer">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            disabled={busy || !canEdit || Boolean(entry?.data.invoiceId)}
            type="submit"
          >
            {busy && <Loader2 size={15} className="spin" />}
            {entry
              ? t("Save changes")
              : kind === "invoice"
                ? status === "draft"
                  ? t("Create draft")
                  : t("Create invoice")
                : t(`Add ${titles[kind]}`)}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NotesField({
  label,
  rows,
  value,
  onValueChange,
  placeholder,
}: {
  label: string;
  rows: number;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
}) {
  useI18n();
  return (
    <Field label={label}>
      <Textarea
        rows={rows}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={placeholder}
      />
    </Field>
  );
}
