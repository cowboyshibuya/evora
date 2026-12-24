import { t, useI18n } from "@/lib/i18n/react";
import { DataTable } from "./ui/data-table";
import { useState } from "react";
import { Download, Loader2, Pencil, Check, Send } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Status } from "./common";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";
import {
  recordedInvoiceTotals,
  invoiceLineAmount,
  invoiceStatus,
  isOutstandingInvoice,
} from "@/lib/invoices";
import { useWorkspace } from "@/lib/workspace-context";
import { api } from "@/lib/api";
import { download, invoicePdf } from "@/lib/export";
import { money, shortDate, today } from "@/lib/utils";
import type { Entry, InvoiceLine } from "@/lib/types";

export function InvoiceDetail({
  entry,
  onClose,
  onEdit,
}: {
  entry: Entry;
  onClose: () => void;
  onEdit: () => void;
}) {
  useI18n();
  const { workspace, reload, saveEntry, canEdit } = useWorkspace(),
    [busy, setBusy] = useState(false),
    [paidOn, setPaidOn] = useState(today()),
    [source, setSource] = useState(workspace.accounts[0]?.id || "none");
  const company = workspace.company!,
    lines = (entry.data.lines as InvoiceLine[]) || [],
    { subtotal, tax } = recordedInvoiceTotals(entry);
  // A payment that was already imported must be linked, not added again.
  const signed =
      entry.data.direction === "payable" ? -entry.amount : entry.amount,
    matches = workspace.entries.filter(
      (e) =>
        e.kind === "transaction" && e.amount === signed && !e.data.invoiceId,
    ),
    linked = matches.find((e) => e.id === source),
    unpaid = isOutstandingInvoice(entry);
  const exportPdf = async () => {
    try {
      download(
        await invoicePdf(entry, company),
        `${entry.data.number}.pdf`,
        "application/pdf",
      );
      toast.success(t("Invoice downloaded."));
    } catch {
      toast.error(t("Unable to generate the invoice. Please try again."), {
        duration: Infinity,
      });
    }
  };
  const pay = async () => {
    setBusy(true);
    try {
      await api(
        `entries/${entry.id}/pay`,
        {
          method: "POST",
          body: JSON.stringify(
            linked
              ? { transactionId: linked.id }
              : { date: paidOn, accountId: source === "none" ? null : source },
          ),
        },
        company.id,
      );
      await reload();
      toast.success(t("Payment recorded. Your accounts are up to date."));
      onClose();
    } catch (e) {
      toast.error((e as Error).message, { duration: Infinity });
    } finally {
      setBusy(false);
    }
  };
  const markSent = async () => {
    setBusy(true);
    try {
      await saveEntry({ ...entry, status: "sent" }, entry.id);
      onClose();
    } catch (e) {
      toast.error((e as Error).message, { duration: Infinity });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={String(entry.data.number)}
      description={entry.title}
      size="wide"
    >
      <div className="dialog-body invoice-preview">
        <div className="invoice-top">
          <div>
            <h2>{company.name}</h2>
            <p className="preserve-lines">{company.address}</p>
            <p>{company.email}</p>
            <p>{company.taxId}</p>
          </div>
          <div>
            <span className="invoice-word">
              {entry.data.direction === "payable"
                ? t("Supplier bill")
                : t("Invoice")}
            </span>
            <Status value={invoiceStatus(entry)} />
          </div>
        </div>
        <div className="invoice-address">
          <div>
            <span className="field-hint">
              {entry.data.direction === "payable"
                ? t("Supplier")
                : t("Bill to")}
            </span>
            <strong>{String(entry.data.client)}</strong>
            <span>{String(entry.data.clientEmail || "")}</span>
          </div>
          <div>
            <span className="field-hint">{t("Issued")}</span>
            <strong>
              {shortDate(String(entry.data.issuedDate || entry.date))}
            </strong>
            <span className="field-hint">
              {t("Due")}
              {shortDate(entry.date)}
            </span>
          </div>
        </div>
        <DataTable
          variant="invoice"
          rows={lines}
          rowKey={(_row, i) => i}
          columns={[
            {
              id: "description",
              header: t("Description"),
              cell: (line) => line.description,
            },
            {
              id: "quantity",
              header: t("Qty"),
              cell: (line) => line.quantity,
            },
            {
              id: "amount",
              header: t("Amount"),
              cell: (line) => money(invoiceLineAmount(line), company.currency),
              align: "right",
              cellClassName: "right",
            },
          ]}
        />
        <div className="invoice-totals">
          <p>
            <span>{t("Subtotal")}</span>
            {money(subtotal, company.currency)}
          </p>
          <p>
            <span>
              {t("VAT (")}
              {String(entry.data.taxRate)}%)
            </span>
            {money(tax, company.currency)}
          </p>
          <strong>
            <span>{t("Amount due")}</span>
            {money(entry.amount, company.currency)}
          </strong>
        </div>
        {Boolean(entry.data.notes) && (
          <p className="muted preserve-lines">{String(entry.data.notes)}</p>
        )}
        {Boolean(entry.data.paymentDetails) && (
          <div className="payment-details">
            <span className="field-hint">{t("Payment details")}</span>
            <p>{String(entry.data.paymentDetails)}</p>
          </div>
        )}
        {canEdit && unpaid && (
          <div className="form-grid payment-form">
            <Field
              label={t("Where is the payment?")}
              hint={
                matches.length
                  ? t("Transactions with this exact amount are listed first.")
                  : t("No imported transaction has this exact amount yet.")
              }
            >
              <Select
                label={t("Where is the payment?")}
                value={source}
                onValueChange={setSource}
                options={[
                  ...matches.map((e) => ({
                    value: e.id,
                    label: `${shortDate(e.date)} · ${e.title}`,
                  })),
                  ...workspace.accounts.map((a) => ({
                    value: a.id,
                    label: t("Add it to {name}", { name: a.name }),
                  })),
                  { value: "none", label: t("Not from a bank account") },
                ]}
              />
            </Field>
            {!linked && (
              <Field label={t("Payment date")}>
                <Input
                  type="date"
                  required
                  value={paidOn}
                  onChange={(e) => setPaidOn(e.target.value)}
                />
              </Field>
            )}
          </div>
        )}
        {entry.status === "paid" && (
          <div className="success-message">
            <Check size={17} />
            {entry.data.direction === "payable"
              ? t("Payment made")
              : t("Payment received")}
            {entry.data.paidAt
              ? t(" on {value0}", {
                  value0: shortDate(String(entry.data.paidAt).slice(0, 10)),
                })
              : ""}
            .
          </div>
        )}
      </div>
      <div className="dialog-footer">
        <Button variant="outline" onClick={exportPdf}>
          <Download size={15} />
          {t("Download PDF")}
        </Button>
        {canEdit && entry.status !== "paid" && (
          <>
            <Button variant="ghost" onClick={onEdit}>
              <Pencil size={15} />
              {t("Edit")}
            </Button>
            <Button
              disabled={busy}
              onClick={entry.status === "draft" ? markSent : pay}
            >
              {busy ? (
                <Loader2 className="spin" size={15} />
              ) : entry.status === "draft" ? (
                <Send size={15} />
              ) : (
                <Check size={15} />
              )}
              {entry.status === "draft"
                ? entry.data.direction === "payable"
                  ? t("Mark as received")
                  : t("Mark as sent")
                : t("Record payment")}
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}
