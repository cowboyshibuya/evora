import { errorMessage } from "@/lib/i18n";
import { t, plural, useI18n } from "@/lib/i18n/react";
import { DataTable } from "./ui/data-table";
import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { download } from "@/lib/export";
import { money } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field } from "./ui/input";
import { Select } from "./ui/select";
import type { EntryInput } from "@/lib/types";
import { entryInput } from "@/lib/validation";

const guess = (headers: string[], words: string[]) =>
  headers.find((h) => words.includes(h.toLowerCase())) || "none";
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { locale } = useI18n();
  const { workspace, reload } = useWorkspace(),
    input = useRef<HTMLInputElement>(null),
    [rows, setRows] = useState<Record<string, string>[]>([]),
    [headers, setHeaders] = useState<string[]>([]),
    [filename, setFilename] = useState(""),
    [hash, setHash] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [mapping, setMapping] = useState({
    title: "none",
    date: "none",
    amount: "none",
    category: "none",
  });
  const read = async (file: File) => {
    setError("");
    if (file.size > 2 * 1048576)
      return setError(t("Choose a CSV smaller than 2 MB."));
    const text = await file.text(),
      parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
      }),
      keys = parsed.meta.fields || [];
    if (parsed.errors.length)
      return setError(
        t("Unable to read this CSV: {value0}", {
          value0: parsed.errors[0].message,
        }),
      );
    if (!parsed.data.length || parsed.data.length > 100)
      return setError(t("Choose a CSV with between 1 and 100 transactions."));
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(text),
    );
    setHash(
      Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(""),
    );
    setRows(parsed.data);
    setHeaders(keys);
    setFilename(file.name);
    setMapping({
      title: guess(keys, [
        "title",
        "description",
        "name",
        "reference",
        "titre",
        "libellé",
        "libelle",
        "référence",
      ]),
      date: guess(keys, ["date", "transaction date", "date de transaction"]),
      amount: guess(keys, [
        "amount",
        "amount (minor units)",
        "total",
        "montant",
      ]),
      category: guess(keys, ["category", "catégorie", "categorie"]),
    });
  };
  const { records, errors } = useMemo(() => {
    const records: EntryInput[] = [],
      errors: string[] = [];
    if (
      ["title", "date", "amount"].some(
        (k) => mapping[k as keyof typeof mapping] === "none",
      )
    )
      return {
        records,
        errors: ["Match a description, date, and amount column to continue."],
      };
    rows.forEach((row, i) => {
      const raw = (row[mapping.amount] || "").trim().replace(/[€$£\s]/g, ""),
        amount = Number(
          raw.includes(",") && raw.lastIndexOf(",") > raw.lastIndexOf(".")
            ? raw.replaceAll(".", "").replace(",", ".")
            : raw.replaceAll(",", ""),
        );
      const candidate = {
        kind: "transaction",
        title: row[mapping.title],
        date: row[mapping.date],
        amount: Math.round(
          amount * (mapping.amount.toLowerCase().includes("minor") ? 1 : 100),
        ),
        category:
          row[mapping.category] || (amount > 0 ? "Client work" : "Other"),
        status: "completed",
        data: { method: "Imported", importFile: filename },
      };
      const parsed = entryInput.safeParse(candidate);
      if (!raw || !Number.isFinite(amount) || !parsed.success)
        errors.push(
          t("Row {row}: {message}", {
            row: i + 2,
            message: t(
              !raw || !Number.isFinite(amount)
                ? "Enter a valid amount."
                : parsed.error?.issues[0].message ||
                    "Check the information you entered.",
            ),
          }),
        );
      else records.push(parsed.data);
    });
    return { records, errors };
  }, [rows, mapping, filename, locale]);
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ imported: number }>(
        "import",
        { method: "POST", body: JSON.stringify({ records, hash }) },
        workspace.company!.id,
      );
      await reload();
      toast.success(
        t("{value0} transactions imported.", { value0: result.imported }),
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("Bring your books along.")}
      description={t(
        "Import transactions from a CSV exported by your spreadsheet or bank.",
      )}
      size={rows.length ? "wide" : "default"}
    >
      <div className="dialog-body">
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label={t("Import CSV file")}
          onChange={(e) => {
            if (e.target.files?.[0]) read(e.target.files[0]);
            e.target.value = "";
          }}
        />
        {!rows.length ? (
          <>
            <button
              className="import-dropzone"
              onClick={() => input.current?.click()}
            >
              <FileSpreadsheet size={32} />
              <strong>{t("Choose a CSV file")}</strong>
              <span>{t("Up to 100 transactions · 2 MB maximum")}</span>
            </button>
            <p className="field-hint">
              {t(
                "Use ISO dates (YYYY-MM-DD). Amounts are in {currency}: positive for income, negative for expenses. Match your columns before importing.",
                { currency: workspace.company?.currency },
              )}
            </p>
            <Button
              variant="ghost"
              onClick={() =>
                download(
                  "Description,Date,Amount,Category\nClient payment,2026-10-19,1500.00,Client work\nSoftware subscription,2026-10-19,-49.00,Software\n",
                  "evora-import-template.csv",
                  "text/csv",
                )
              }
            >
              <Download size={14} />
              {t("Download a template")}
            </Button>
          </>
        ) : (
          <>
            <div className="import-file">
              <FileSpreadsheet size={20} />
              <span>
                <strong>{filename}</strong>
                <small>
                  {rows.length} {t("rows found")}
                </small>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => input.current?.click()}
              >
                {t("Change file")}
              </Button>
            </div>
            <div className="form-grid">
              {(
                [
                  { key: "title", label: t("Description column") },
                  { key: "date", label: t("Date column") },
                  { key: "amount", label: t("Amount column") },
                  { key: "category", label: t("Category column (optional)") },
                ] as const
              ).map((m) => (
                <Field label={m.label} key={m.key}>
                  <Select
                    label={m.label}
                    value={mapping[m.key]}
                    onValueChange={(value) =>
                      setMapping((current) => ({ ...current, [m.key]: value }))
                    }
                    options={[
                      { value: "none", label: t("Choose a column") },
                      ...headers,
                    ]}
                  />
                </Field>
              ))}
            </div>
            {errors.length ? (
              <div className="form-error" role="alert">
                {errors.slice(0, 5).map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
                {errors.length > 5 && (
                  <p>
                    {t("And")}
                    {errors.length - 5} {t("more rows to check.")}
                  </p>
                )}
              </div>
            ) : (
              <div className="success-message">
                <Check size={16} />
                {records.length}{" "}
                {t("transactions ready. Review the preview below.")}
              </div>
            )}
            <DataTable
              rows={records.slice(0, 6)}
              rowKey={(_row, i) => i}
              columns={[
                {
                  id: "description",
                  header: t("Description"),
                  cell: (r) => r.title,
                },
                { id: "date", header: t("Date"), cell: (r) => r.date },
                {
                  id: "category",
                  header: t("Category"),
                  cell: (r) => r.category,
                },
                {
                  id: "amount",
                  header: t("Amount"),
                  cell: (r) => money(r.amount, workspace.company?.currency),
                  align: "right",
                  cellClassName: "right",
                },
              ]}
            />
            <p className="field-hint">
              {t(
                "Importing the same file twice will not create duplicate transactions.",
              )}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {errorMessage(error)}
          </p>
        )}
      </div>
      <div className="dialog-footer">
        <Button variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        {rows.length > 0 && (
          <Button disabled={busy || errors.length > 0} onClick={submit}>
            {busy ? (
              <Loader2 className="spin" size={15} />
            ) : (
              <Upload size={15} />
            )}
            {plural(
              records.length,
              "Import {count} transaction",
              "Import {count} transactions",
            )}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
