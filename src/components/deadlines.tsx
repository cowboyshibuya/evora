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
import { Field, Input, Textarea } from "./ui/input";
import { Select } from "./ui/select";

const STATUS_LABELS: Record<Deadline["status"], string> = {
  "to confirm": "To confirm",
  confirmed: "Confirmed",
  filed: "Filed",
};

export function Deadlines() {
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
        title="Deadlines"
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            Add deadline
          </Button>
        }
      />
      <section
        className="panel full-table-panel cash-section"
        aria-label="Recorded deadlines"
      >
        <PanelHeading title="Recorded deadlines" />
        <p className="panel-note">
          Evora keeps the dates and the proof. It does not check whether the
          company is compliant.
        </p>
        {deadlines.length ? (
          <DataTable
            rows={deadlines}
            rowKey={(d) => d.id}
            columns={[
              {
                id: "date",
                header: "Date",
                cell: (d) => (
                  <span className="cell-stack">
                    {shortDate(d.date)}
                    {d.status !== "filed" && d.date < date && (
                      <small className="danger">Date has passed</small>
                    )}
                  </span>
                ),
              },
              {
                id: "title",
                header: "Deadline",
                cell: (d) => (
                  <span className="cell-stack">
                    <button
                      className="text-link"
                      disabled={!canEdit}
                      onClick={() => setEditing(d)}
                    >
                      {d.title}
                    </button>
                    {d.note && <small>{d.note}</small>}
                  </span>
                ),
              },
              {
                id: "status",
                header: "Status",
                cell: (d) => (
                  <span className="category-badge">
                    {STATUS_LABELS[d.status]}
                  </span>
                ),
              },
              {
                id: "proof",
                header: "Proof",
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
                    "None attached"
                  );
                },
              },
            ]}
          />
        ) : (
          <Empty
            icon={<CalendarClock size={24} />}
            title="No deadlines"
            description="Add the filings your accountant expects from you."
          />
        )}
      </section>
      {irish && canEdit && templates.length > 0 && (
        <section
          className="panel cash-section"
          aria-label="Usual deadlines for an Irish company"
        >
          <PanelHeading title="Usual deadlines for an Irish company" />
          <p className="panel-note">
            These dates are estimates from the usual rules and may not apply to
            you. Confirm each one with your accountant.
          </p>
          {templates.map((t) => (
            <div className="classify-row" key={t.title}>
              <div>
                <strong>
                  {t.title}
                  {t.date ? `, ${shortDate(t.date)}` : ""}
                </strong>
                <small>{t.note}</small>
                {!t.date && (
                  <Field label="Annual return date on the companies register">
                    <Input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                    />
                  </Field>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                aria-label={`Add ${t.title}`}
                onClick={() => add(t)}
              >
                Add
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
      title={deadline.id ? "Edit deadline" : "Add deadline"}
      submitLabel="Save deadline"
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
          "Deadline saved.",
        )
      }
    >
      <Field label="Deadline">
        <Input
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label="Date">
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Status">
          <Select
            label="Status"
            value={status}
            onValueChange={setStatus}
            options={DEADLINE_STATUSES.map((value) => ({
              value,
              label: STATUS_LABELS[value],
            }))}
          />
        </Field>
      </div>
      <Field
        label="Proof"
        hint="Upload the receipt or acknowledgement in Documents first."
      >
        <Select
          label="Proof"
          value={documentId}
          onValueChange={setDocumentId}
          options={[
            { value: "none", label: "None attached" },
            ...documents.map((d) => ({ value: d.id, label: d.title })),
          ]}
        />
      </Field>
      <Field label="Note">
        <Textarea
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      {deadline.id && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (window.confirm("Delete this deadline?"))
              send(
                "DELETE",
                `deadlines/${deadline.id}`,
                undefined,
                "Deadline deleted.",
              ).then(onClose, showError);
          }}
        >
          Delete deadline
        </Button>
      )}
    </FormDialog>
  );
}
