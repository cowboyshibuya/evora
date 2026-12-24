import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import {
  DEADLINE_STATUSES,
  irishTemplates,
  type DeadlineTemplate,
} from "@/lib/deadlines";
import type { Deadline } from "@/lib/types";
import { shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { FormDialog } from "./form-dialog";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { FormMore } from "./ui/form-more";
import { Field, Input, Textarea } from "./ui/input";
import { Select } from "./ui/select";

const STATUS_LABELS: Record<Deadline["status"], string> = {
  "to confirm": "To confirm",
  confirmed: "Confirmed",
  filed: "Filed",
};

export function Deadlines() {
  useI18n();
  const { workspace, canEdit, openEntry } = useWorkspace(),
    { deadlines, company, entries } = workspace,
    [editing, setEditing] = useState<Partial<Deadline> | null>(null),
    [returnDate, setReturnDate] = useState("");
  const date = today(),
    irish = company?.country === "Ireland";
  const templates = irishTemplates(
    date,
    company?.fiscalMonth ?? 1,
    returnDate,
  ).filter(
    (t) => !deadlines.some((d) => d.title === t.title && d.status !== "filed"),
  );
  const add = (template: DeadlineTemplate) =>
    setEditing({ ...template, status: "to confirm" });
  return (
    <>
      <PageHeader
        title={t("Deadlines")}
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            {t("Add deadline")}
          </Button>
        }
      />
      <section
        className="panel full-table-panel cash-section"
        aria-label={t("Recorded deadlines")}
      >
        <PanelHeading title={t("Recorded deadlines")} />
        <p className="panel-note">
          {t(
            "Evora keeps the dates and the proof. It does not check whether the company is compliant.",
          )}
        </p>
        {deadlines.length ? (
          <DataTable
            rows={deadlines}
            rowKey={(d) => d.id}
            columns={[
              {
                id: "date",
                header: t("Date"),
                cell: (d) => (
                  <span className="cell-stack">
                    {shortDate(d.date)}
                    {d.status !== "filed" && d.date < date && (
                      <small className="danger">{t("Date has passed")}</small>
                    )}
                  </span>
                ),
              },
              {
                id: "title",
                header: t("Deadline"),
                cell: (d) => (
                  <span className="cell-stack">
                    <button
                      className="text-link"
                      disabled={!canEdit}
                      onClick={() => setEditing(d)}
                    >
                      {t(d.title)}
                    </button>
                    {d.note && <small>{t(d.note)}</small>}
                  </span>
                ),
              },
              {
                id: "status",
                header: t("Status"),
                cell: (d) => (
                  <span className="category-badge">
                    {t(STATUS_LABELS[d.status])}
                  </span>
                ),
              },
              {
                id: "proof",
                header: t("Proof"),
                cell: (d) => {
                  const proof = entries.find((e) => e.id === d.documentId);
                  return proof ? (
                    <button
                      className="text-link"
                      onClick={() => openEntry(proof)}
                    >
                      {proof.title}
                    </button>
                  ) : (
                    t("None attached")
                  );
                },
              },
            ]}
          />
        ) : (
          <Empty
            icon={<CalendarClock size={24} />}
            title={t("No deadlines")}
            description={t("Add the filings your accountant expects from you.")}
          />
        )}
      </section>
      {irish && canEdit && templates.length > 0 && (
        <section
          className="panel cash-section"
          aria-label={t("Usual deadlines for an Irish company")}
        >
          <PanelHeading title={t("Usual deadlines for an Irish company")} />
          <p className="panel-note">
            {t(
              "These dates are estimates from the usual rules and may not apply to you. Confirm each one with your accountant.",
            )}
          </p>
          {templates.map((template) => (
            <div className="classify-row" key={template.title}>
              <div>
                <strong>
                  {t(template.title)}
                  {template.date ? `, ${shortDate(template.date)}` : ""}
                </strong>
                <small>{t(template.note)}</small>
                {!template.date && (
                  <Field
                    label={t("Annual return date on the companies register")}
                  >
                    <Input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                    />
                  </Field>
                )}
              </div>
              <Button
                variant="outline"
                aria-label={t("Add {title}", { title: t(template.title) })}
                onClick={() => add(template)}
              >
                {t("Add")}
              </Button>
            </div>
          ))}
        </section>
      )}
      {editing && (
        <DeadlineForm deadline={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function DeadlineForm({
  deadline,
  onClose,
}: {
  deadline: Partial<Deadline>;
  onClose: () => void;
}) {
  useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    documents = workspace.entries.filter((e) => e.kind === "document");
  const [title, setTitle] = useState(deadline.title || ""),
    [date, setDate] = useState(deadline.date || ""),
    [status, setStatus] = useState<string>(deadline.status || "to confirm"),
    [note, setNote] = useState(deadline.note || ""),
    [documentId, setDocumentId] = useState(
      documents.some((d) => d.id === deadline.documentId)
        ? deadline.documentId!
        : "none",
    );
  return (
    <FormDialog
      title={deadline.id ? t("Edit deadline") : t("Add deadline")}
      submitLabel={t("Save deadline")}
      onClose={onClose}
      onSubmit={() =>
        send(
          deadline.id ? "PUT" : "POST",
          deadline.id ? `deadlines/${deadline.id}` : "deadlines",
          {
            title,
            date,
            status,
            note,
            documentId: documentId === "none" ? null : documentId,
          },
          t("Deadline saved."),
        )
      }
    >
      <Field label={t("Deadline")}>
        <Input
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label={t("Date")}>
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label={t("Status")}>
          <Select
            label={t("Status")}
            value={status}
            onValueChange={setStatus}
            options={DEADLINE_STATUSES.map((value) => ({
              value,
              label: STATUS_LABELS[value],
            }))}
          />
        </Field>
      </div>
      <FormMore open={Boolean(deadline.id)} contains={t("Proof, note")}>
        <Field
          label={t("Proof")}
          hint={t("Upload the receipt or acknowledgement in Documents first.")}
        >
          <Select
            label={t("Proof")}
            value={documentId}
            onValueChange={setDocumentId}
            options={[
              { value: "none", label: t("None attached") },
              ...documents.map((d) => ({ value: d.id, label: d.title })),
            ]}
          />
        </Field>
        <Field label={t("Note")}>
          <Textarea
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </FormMore>
      {deadline.id && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (window.confirm(t("Delete this deadline?")))
              send(
                "DELETE",
                `deadlines/${deadline.id}`,
                undefined,
                t("Deadline deleted."),
              ).then(onClose, showError);
          }}
        >
          {t("Delete deadline")}
        </Button>
      )}
    </FormDialog>
  );
}
