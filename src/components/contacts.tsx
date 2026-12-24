import { t, plural, useI18n } from "@/lib/i18n/react";
import { SearchInput } from "./ui/search-input";
import { DataTable, TableToolbar, TableFooter } from "./ui/data-table";
import { useState } from "react";
import { Download, Plus } from "lucide-react";
import { useWorkspace } from "@/lib/workspace-context";
import { Button } from "./ui/button";
import { Select } from "./ui/select";
import { Avatar, Empty, PageHeader, RecordMenu } from "./common";

export function Contacts() {
  useI18n();
  const {
      workspace,
      createEntry,
      openEntry,
      deleteEntry,
      exportData,
      canEdit,
    } = useWorkspace(),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all");
  const contacts = workspace.entries.filter(
    (e) =>
      e.kind === "contact" &&
      (filter === "all" || e.category === filter) &&
      `${e.title} ${e.data.person} ${e.data.email}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        title={t("The people behind the work.")}
        actions={
          <>
            <Button variant="outline" onClick={() => exportData("contact")}>
              <Download size={15} />
              {t("Export")}
            </Button>
            <Button disabled={!canEdit} onClick={() => createEntry("contact")}>
              <Plus size={16} />
              {t("Add contact")}
            </Button>
          </>
        }
      />
      <section className="panel full-table-panel">
        <TableToolbar>
          <SearchInput
            label={t("Search contacts")}
            value={query}
            onValueChange={setQuery}
            placeholder={t("Search contacts…")}
          />
          <Select
            label={t("Filter contacts")}
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: "all", label: t("All relationships") },
              "Client",
              "Supplier",
              "Partner",
              "Accountant",
              "Other",
            ]}
          />
        </TableToolbar>
        <DataTable
          rows={contacts}
          rowKey={(contact) => contact.id}
          columns={[
            {
              id: "company",
              header: t("Company"),
              cell: (contact) => (
                <button
                  className="client-cell"
                  onClick={() => openEntry(contact)}
                >
                  <Avatar name={contact.title} tone="party" />
                  <strong>{contact.title}</strong>
                </button>
              ),
            },
            {
              id: "person",
              header: t("Contact person"),
              cell: (contact) => String(contact.data.person || "—"),
            },
            {
              id: "email",
              header: t("Email"),
              cell: (contact) =>
                contact.data.email ? (
                  <a
                    className="email-link"
                    href={`mailto:${contact.data.email}`}
                  >
                    {String(contact.data.email)}
                  </a>
                ) : (
                  "—"
                ),
            },
            {
              id: "relationship",
              header: t("Relationship"),
              cell: (contact) => (
                <span className="category-badge">{t(contact.category)}</span>
              ),
            },
            {
              id: "phone",
              header: t("Phone"),
              cell: (contact) => String(contact.data.phone || "—"),
              cellClassName: "muted",
            },
            {
              id: "actions",
              header: null,
              cell: (contact) =>
                canEdit && (
                  <RecordMenu
                    onEdit={() => openEntry(contact)}
                    onDelete={() => deleteEntry(contact)}
                  />
                ),
            },
          ]}
        />
        {!contacts.length && (
          <Empty
            title={t("Good work starts with good people")}
            description={t("Add your first client, supplier, or partner.")}
            action={
              <Button
                variant="outline"
                disabled={!canEdit}
                onClick={() => createEntry("contact")}
              >
                <Plus size={15} />
                {t("Add a contact")}
              </Button>
            }
          />
        )}
        <TableFooter>
          {plural(contacts.length, "{count} contact", "{count} contacts")}
        </TableFooter>
      </section>
    </>
  );
}
