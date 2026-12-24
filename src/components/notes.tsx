import { t, plural, useI18n } from "@/lib/i18n/react";
import { SearchInput } from "./ui/search-input";
import { useState } from "react";
import { Download, Pin, Plus } from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/lib/workspace-context";
import { download } from "@/lib/export";
import { shortDate } from "@/lib/utils";
import { Button } from "./ui/button";
import { Tabs } from "./ui/tabs";
import { Empty, PageHeader, RecordMenu } from "./common";
import { DropdownItem } from "./ui/dropdown-menu";

export function Notes() {
  useI18n();
  const {
      workspace,
      createEntry,
      openEntry,
      saveEntry,
      deleteEntry,
      exportData,
      canEdit,
    } = useWorkspace(),
    [query, setQuery] = useState(""),
    [tab, setTab] = useState("all");
  const notes = workspace.entries.filter((e) => e.kind === "note"),
    categories = [...new Set(notes.map((e) => e.category))],
    filtered = notes
      .filter(
        (e) =>
          (tab === "all" ||
            (tab === "pinned" && e.data.pinned) ||
            e.category === tab) &&
          `${e.title} ${e.data.content || ""}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      )
      .sort(
        (a, b) =>
          Number(Boolean(b.data.pinned)) - Number(Boolean(a.data.pinned)) ||
          b.updatedAt.localeCompare(a.updatedAt),
      );
  return (
    <>
      <PageHeader
        title={t("For the things worth keeping.")}
        actions={
          <>
            <Button variant="outline" onClick={() => exportData("note")}>
              <Download size={15} />
              {t("Export notes")}
            </Button>
            <Button disabled={!canEdit} onClick={() => createEntry("note")}>
              <Plus size={16} />
              {t("Write a note")}
            </Button>
          </>
        }
      />
      <div className="notes-toolbar">
        <Tabs
          value={tab}
          onValueChange={setTab}
          label={t("Note collections")}
          items={[
            { value: "all", label: t("All notes"), count: notes.length },
            { value: "pinned", label: t("Pinned") },
            ...categories.map((c) => ({ value: c, label: c })),
          ]}
        />
        <SearchInput
          label={t("Search notes")}
          placeholder={t("Find a thought…")}
          value={query}
          onValueChange={setQuery}
        />
      </div>
      <div
        id="filter-results"
        role="tabpanel"
        aria-label={t("Notes")}
        className="notes-grid"
      >
        {filtered.map((note) => (
          <article className="note-card" key={note.id}>
            <div className="note-card-top">
              <span className="category-badge">{t(note.category)}</span>
              <div>
                {Boolean(note.data.pinned) && <Pin size={13} />}
                {canEdit && (
                  <RecordMenu
                    onEdit={() => openEntry(note)}
                    onDelete={() => deleteEntry(note)}
                    extra={
                      <>
                        <DropdownItem
                          onSelect={() =>
                            saveEntry(
                              {
                                ...note,
                                data: {
                                  ...note.data,
                                  pinned: !note.data.pinned,
                                },
                              },
                              note.id,
                            ).catch((e) =>
                              toast.error(e.message, { duration: Infinity }),
                            )
                          }
                        >
                          <Pin size={15} />
                          {note.data.pinned ? t("Unpin note") : t("Pin note")}
                        </DropdownItem>
                        <DropdownItem
                          onSelect={() => {
                            download(
                              `# ${note.title}\n\n${note.data.content || ""}`,
                              `${note.title.replace(/[/\\]/g, "_")}.md`,
                              "text/markdown",
                            );
                            toast.success(t("Note downloaded."));
                          }}
                        >
                          <Download size={15} />
                          {t("Download Markdown")}
                        </DropdownItem>
                      </>
                    }
                  />
                )}
              </div>
            </div>
            <button className="note-content" onClick={() => openEntry(note)}>
              <h2>{note.title}</h2>
              <p>{String(note.data.content || t("Start writing…"))}</p>
            </button>
            <div className="note-card-footer">
              <span>
                {t("Edited {date}", {
                  date: shortDate(note.updatedAt.slice(0, 10), "dd MMM"),
                })}
              </span>
              <span>
                {plural(
                  String(note.data.content || "")
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean).length,
                  "{count} word",
                  "{count} words",
                )}
              </span>
            </div>
          </article>
        ))}
        {canEdit && (
          <button className="new-note-card" onClick={() => createEntry("note")}>
            <Plus size={24} />
            <strong>{t("A little space for a new thought")}</strong>
            <span>{t("Write a note")}</span>
          </button>
        )}
      </div>
      {!filtered.length && query && (
        <Empty
          title={t("No notes for “{value0}”", { value0: query })}
          description={t("Try another word, or clear your search.")}
          action={
            <Button variant="outline" onClick={() => setQuery("")}>
              {t("Clear search")}
            </Button>
          }
        />
      )}
    </>
  );
}
