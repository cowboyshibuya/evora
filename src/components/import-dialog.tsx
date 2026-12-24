import { errorMessage } from "@/lib/i18n";
import { t, useI18n, plural } from "@/lib/i18n/react";
import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { download } from "@/lib/export";
import {
  DATE_FORMATS,
  EMPTY_SETTINGS,
  IMPORT_FIELDS,
  IMPORT_MAX_ROWS,
  planImport,
  importedTitle,
  presetFor,
  readRows,
  REVOLUT_BUSINESS,
  suggestMapping,
  type ImportDecision,
  type ImportSettings,
  type PlannedRow,
} from "@/lib/import";
import { money, shortDate } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Dialog } from "./ui/dialog";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";
import { Tabs } from "./ui/tabs";

const FILE_LIMIT = 10 * 1048576,
  PREVIEW = 100;
const STATUS_LABEL = {
  new: "New",
  duplicate: "Already here",
  review: "Needs review",
} as const;
type Status = keyof typeof STATUS_LABEL;

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { locale } = useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    input = useRef<HTMLInputElement>(null),
    currency = workspace.company!.currency,
    presets = [...workspace.presets, REVOLUT_BUSINESS];
  const [accountId, setAccountId] = useState(workspace.accounts[0]?.id || ""),
    [raw, setRaw] = useState<Record<string, string>[]>([]),
    [headers, setHeaders] = useState<string[]>([]),
    [filename, setFilename] = useState(""),
    [settings, setSettings] = useState<ImportSettings>(EMPTY_SETTINGS),
    [preset, setPreset] = useState(""),
    [presetName, setPresetName] = useState(""),
    [decisions, setDecisions] = useState<Record<string, ImportDecision>>({}),
    [tab, setTab] = useState<Status>("new"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (next: Partial<ImportSettings>) => {
    setSettings((s) => ({ ...s, ...next }));
    setDecisions({});
  };
  const readFile = async (file: File) => {
    setError("");
    if (file.size > FILE_LIMIT)
      return setError(t("Choose a CSV smaller than 10 MB."));
    const parsed = Papa.parse<Record<string, string>>(await file.text(), {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
      }),
      keys = parsed.meta.fields || [];
    if (parsed.errors.length)
      return setError(
        t("Unable to read this CSV: {message}", {
          message: parsed.errors[0].message,
        }),
      );
    if (!parsed.data.length)
      return setError(t("This CSV has no transactions."));
    if (parsed.data.length > IMPORT_MAX_ROWS)
      return setError(
        t(
          "This file has {count} rows. Export a shorter period: the limit is {IMPORT_MAX_ROWS}.",
          { count: parsed.data.length, IMPORT_MAX_ROWS },
        ),
      );
    const saved = presetFor(keys, workspace.presets);
    setRaw(parsed.data);
    setHeaders(keys);
    setFilename(file.name);
    setDecisions({});
    setPreset(saved?.id || "");
    setSettings(
      saved?.settings || { ...EMPTY_SETTINGS, mapping: suggestMapping(keys) },
    );
  };
  const read = useMemo(
      () => readRows(raw, settings, currency),
      [raw, settings, currency, locale],
    ),
    plan = useMemo(
      () => planImport(read.rows, workspace.entries, accountId),
      [read.rows, workspace.entries, accountId, locale],
    );
  const by = (status: Status) => plan.filter((p) => p.status === status),
    review = by("review"),
    chosen = review.filter((p) =>
      ["add", "same"].includes(decisions[p.row.line]),
    ).length,
    total = by("new").length + chosen,
    ready = !read.questions.length && !read.errors.length;
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await send<{
        added: number;
        matched: number;
        duplicates: number;
        leftOut: number;
      }>(
        "POST",
        "import",
        { accountId, filename, rows: read.rows, decisions },
        (r) =>
          [
            t("{added} added", { added: r.added }),
            r.matched && t("{matched} matched", { matched: r.matched }),
            r.duplicates &&
              t("{duplicates} already here", { duplicates: r.duplicates }),
            r.leftOut && t("{leftOut} left out", { leftOut: r.leftOut }),
          ]
            .filter(Boolean)
            .join(", ") + ".",
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const columns = [
    { value: "none", label: t("Not in this file") },
    ...headers.filter(Boolean),
  ];
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("Import transactions")}
      description={t("Import transactions from a CSV exported by your bank.")}
      size={raw.length ? "wide" : "default"}
    >
      <div className="dialog-body">
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label={t("Import CSV file")}
          onChange={(e) => {
            if (e.target.files?.[0])
              readFile(e.target.files[0]).catch(showError);
            e.target.value = "";
          }}
        />
        {!workspace.accounts.length ? (
          <div className="notice">
            <strong>{t("Add a bank account first")}</strong>
            <p>
              {t(
                "Go to Cash and add the account this file comes from. Evora can then compare the result with your bank’s balance.",
              )}
            </p>
          </div>
        ) : !raw.length ? (
          <>
            <button
              className="import-dropzone"
              onClick={() => input.current?.click()}
            >
              <FileSpreadsheet size={32} />
              <strong>{t("Choose a CSV file")}</strong>
              <span>
                {t("Up to {max} transactions · 10 MB maximum", {
                  max: IMPORT_MAX_ROWS,
                })}
              </span>
            </button>
            <p className="field-hint">
              {t(
                "You match the columns next and see every row before anything is saved. Importing the same file twice adds nothing.",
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
                  {plural(
                    raw.length,
                    "{count} row found",
                    "{count} rows found",
                  )}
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
              <Field label={t("Bank account")}>
                <Select
                  label={t("Bank account")}
                  value={accountId}
                  onValueChange={(value) => {
                    setAccountId(value);
                    setDecisions({});
                  }}
                  options={workspace.accounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                  }))}
                />
              </Field>
              <Field label={t("Saved column setup")}>
                <Select
                  label={t("Saved column setup")}
                  value={preset}
                  placeholder={t("Choose a setup")}
                  onValueChange={(id) => {
                    setPreset(id);
                    change(presets.find((p) => p.id === id)!.settings);
                  }}
                  options={presets.map((p) => ({
                    value: p.id,
                    label: p.name,
                  }))}
                />
              </Field>
            </div>
            <details className="import-columns" open={!ready || undefined}>
              <summary>{t("Columns and format")}</summary>
              <div className="form-grid three">
                {IMPORT_FIELDS.map((f) => (
                  <Field label={t(f.label)} key={f.key}>
                    <Select
                      label={t("{label} column", { label: t(f.label) })}
                      value={settings.mapping[f.key] || "none"}
                      onValueChange={(value) => {
                        const mapping = { ...settings.mapping };
                        if (value === "none") delete mapping[f.key];
                        else mapping[f.key] = value;
                        change({ mapping });
                      }}
                      options={columns}
                    />
                  </Field>
                ))}
                <Field label={t("Date format")}>
                  <Select
                    label={t("Date format")}
                    value={settings.dateFormat || read.dateFormat || ""}
                    placeholder={t("Choose a format")}
                    onValueChange={(v) =>
                      change({ dateFormat: v as ImportSettings["dateFormat"] })
                    }
                    options={DATE_FORMATS}
                  />
                </Field>
                <Field label={t("Decimals")}>
                  <Select
                    label={t("Decimals")}
                    value={settings.decimal || read.decimal || ""}
                    placeholder={t("Choose a format")}
                    onValueChange={(v) =>
                      change({ decimal: v as ImportSettings["decimal"] })
                    }
                    options={[
                      { value: ".", label: "1,234.56" },
                      { value: ",", label: "1.234,56" },
                    ]}
                  />
                </Field>
                {settings.mapping.fee && (
                  <Field label={t("Is the fee in the amount?")}>
                    <Select
                      label={t("Is the fee in the amount?")}
                      value={settings.feeMode}
                      placeholder={t("Choose one")}
                      onValueChange={(v) =>
                        change({ feeMode: v as ImportSettings["feeMode"] })
                      }
                      options={[
                        {
                          value: "included",
                          label: t("Yes, already included"),
                        },
                        { value: "separate", label: t("No, charged on top") },
                      ]}
                    />
                  </Field>
                )}
              </div>
              <div className="import-preset">
                <Field label={t("Save this setup as")}>
                  <Input
                    value={presetName}
                    maxLength={80}
                    placeholder={t("e.g. My bank export")}
                    onChange={(e) => setPresetName(e.target.value)}
                  />
                </Field>
                <Button
                  variant="outline"
                  disabled={!presetName.trim() || !ready}
                  onClick={() =>
                    send(
                      "POST",
                      "presets",
                      {
                        name: presetName,
                        headers,
                        settings: {
                          ...settings,
                          dateFormat: read.dateFormat,
                          decimal: read.decimal,
                        },
                      },
                      t(
                        "Setup saved. It is used for files with these columns.",
                      ),
                    ).then(() => setPresetName(""), showError)
                  }
                >
                  {t("Save setup")}
                </Button>
              </div>
            </details>
            {read.questions.length > 0 && (
              <div className="notice" role="status">
                <strong>{t("Before Evora can read this file")}</strong>
                <ul>
                  {read.questions.map((q) => (
                    <li key={q}>
                      {
                        {
                          columns: t(
                            "Match a description, a date, and either an amount or both money in and money out.",
                          ),
                          date: t(
                            "Choose the date format. The day and month cannot be told apart.",
                          ),
                          decimal: t(
                            "Choose how decimals are written. “1,234” could mean two things.",
                          ),
                          fee: t(
                            "Say whether the bank’s fee is already in the amount. Your balance depends on it.",
                          ),
                        }[q]
                      }
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {read.errors.length > 0 && (
              <div className="form-error" role="alert">
                {read.errors.slice(0, 5).map((e) => (
                  <p key={e.line}>
                    {t("Row {row}: {message}", {
                      row: e.line,
                      message: e.message,
                    })}
                  </p>
                ))}
                {read.errors.length > 5 && (
                  <p>
                    {t("And {count} more rows to check.", {
                      count: read.errors.length - 5,
                    })}
                  </p>
                )}
              </div>
            )}
            {ready && (
              <>
                <Tabs
                  label={t("Import preview")}
                  panelId="import-rows"
                  value={tab}
                  onValueChange={(v) => setTab(v as Status)}
                  items={(["new", "duplicate", "review"] as const).map(
                    (status) => ({
                      value: status,
                      label: t(STATUS_LABEL[status]),
                      count: by(status).length,
                    }),
                  )}
                />
                <PreviewTable
                  key={tab}
                  rows={by(tab)}
                  currency={currency}
                  decisions={decisions}
                  onDecide={(lines, decision) =>
                    setDecisions((d) => ({
                      ...d,
                      ...Object.fromEntries(lines.map((l) => [l, decision])),
                    }))
                  }
                />
                {review.length > chosen && (
                  <p className="field-hint">
                    {plural(
                      review.length - chosen,
                      "{count} row will be left out until you review it.",
                      "{count} rows will be left out until you review them.",
                    )}
                  </p>
                )}
              </>
            )}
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
        {raw.length > 0 && (
          <Button disabled={busy || !ready || !total} onClick={submit}>
            {busy ? (
              <Loader2 className="spin" size={15} />
            ) : (
              <Upload size={15} />
            )}
            {ready && !total
              ? t("Nothing new to import")
              : plural(
                  total,
                  "Import {count} transaction",
                  "Import {count} transactions",
                )}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function PreviewTable({
  rows,
  currency,
  decisions,
  onDecide,
}: {
  rows: PlannedRow[];
  currency: string;
  decisions: Record<string, ImportDecision>;
  onDecide: (lines: number[], decision: ImportDecision) => void;
}) {
  useI18n();
  const reviewing = rows[0]?.status === "review",
    matched = rows.filter((p) => p.match && !p.blocked);
  return (
    <div id="import-rows" role="tabpanel" aria-label={t("Rows")}>
      {!rows.length && <p className="panel-note">{t("No rows here.")}</p>}
      {matched.length > 1 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onDecide(
              matched.map((p) => p.row.line),
              "same",
            )
          }
        >
          {t("All {count} matches are the same payments", {
            count: matched.length,
          })}
        </Button>
      )}
      {rows.length > 0 && (
        <DataTable
          rows={rows.slice(0, PREVIEW)}
          rowKey={(p) => p.row.line}
          columns={[
            {
              id: "date",
              header: t("Date"),
              cell: (p) => shortDate(p.row.date),
            },
            {
              id: "description",
              header: t("Description"),
              cell: (p) => (
                <span className="cell-stack">
                  {importedTitle(p.row)}
                  {p.reason && <small>{p.reason}</small>}
                </span>
              ),
            },
            {
              id: "original",
              header: t("Original"),
              cell: (p) =>
                p.row.original?.amount && p.row.original.currency
                  ? money(p.row.original.amount, p.row.original.currency)
                  : "—",
            },
            {
              id: "amount",
              header: t("Amount"),
              cell: (p) => money(p.row.amount, currency),
              align: "right",
              cellClassName: "right",
            },
            ...(reviewing
              ? [
                  {
                    id: "decision",
                    header: t("What to do"),
                    cell: (p: PlannedRow) =>
                      p.blocked ? (
                        t("Left out")
                      ) : (
                        <Select
                          label={t("What to do with row {line}", {
                            line: p.row.line,
                          })}
                          value={decisions[p.row.line] || "skip"}
                          onValueChange={(v) =>
                            onDecide([p.row.line], v as ImportDecision)
                          }
                          options={[
                            { value: "skip", label: t("Leave out") },
                            ...(p.match
                              ? [{ value: "same", label: t("Same payment") }]
                              : []),
                            { value: "add", label: t("Add as new") },
                          ]}
                        />
                      ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {rows.length > PREVIEW && (
        <p className="panel-note">
          {t("Showing the first {PREVIEW} of {count}.", {
            PREVIEW,
            count: rows.length,
          })}
        </p>
      )}
    </div>
  );
}
