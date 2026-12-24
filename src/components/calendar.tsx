import { clientLocale, dateLocale } from "@/lib/i18n";
import { t, useI18n } from "@/lib/i18n/react";
import { PanelHeading } from "./common";
import { QuickAddMenu } from "./quick-add-menu";
import { useState } from "react";
import { toast } from "sonner";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Receipt,
} from "lucide-react";
import { cn, money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { Button } from "./ui/button";
import { Select } from "./ui/select";
import { CheckButton, Empty, PageHeader } from "./common";

export function Calendar() {
  useI18n();
  const { workspace, createEntry, openEntry, saveEntry, exportData, canEdit } =
      useWorkspace(),
    [month, setMonth] = useState(startOfMonth(new Date())),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState(""),
    [showDone, setShowDone] = useState(false);
  const days = eachDayOfInterval({
    start: startOfWeek(month, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const events = workspace.entries.filter(
    (e) =>
      (e.kind === "event" ||
        (e.kind === "invoice" &&
          e.status !== "draft" &&
          e.status !== "paid")) &&
      (filter === "all" || e.kind === filter) &&
      (showDone || e.status !== "done"),
  );
  const visible = events
    .filter((e) =>
      selected
        ? e.date === selected
        : e.date.startsWith(format(month, "yyyy-MM")),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <PageHeader
        title={t("Room to plan ahead.")}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                exportData(
                  "all",
                  format(month, "yyyy-MM-dd"),
                  format(endOfMonth(month), "yyyy-MM-dd"),
                )
              }
            >
              <Download size={15} />
              {t("Export calendar")}
            </Button>
            <Button
              disabled={!canEdit}
              onClick={() =>
                createEntry("event", { date: selected || today() })
              }
            >
              <Plus size={16} />
              {t("Add reminder")}
            </Button>
          </>
        }
      />
      <div className="calendar-layout">
        <section className="panel calendar-panel">
          <div className="calendar-toolbar">
            <div>
              <h2>
                {format(month, "MMMM yyyy", {
                  locale: dateLocale(clientLocale()),
                })}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Previous month")}
                onClick={() => {
                  setMonth(addMonths(month, -1));
                  setSelected("");
                }}
              >
                <ChevronLeft size={17} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Next month")}
                onClick={() => {
                  setMonth(addMonths(month, 1));
                  setSelected("");
                }}
              >
                <ChevronRight size={17} />
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setMonth(startOfMonth(new Date()));
                setSelected(today());
              }}
            >
              {t("Today")}
            </Button>
          </div>
          <div className="calendar-weekdays">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <span key={d}>{t(d)}</span>
            ))}
          </div>
          <div className="calendar-days">
            {days.map((day) => {
              const date = format(day, "yyyy-MM-dd"),
                items = events.filter((e) => e.date === date);
              return (
                <div
                  className={cn(
                    "calendar-day",
                    !isSameMonth(day, month) && "outside",
                    date === selected && "selected",
                  )}
                  key={date}
                >
                  {canEdit ? (
                    <QuickAddMenu
                      date={date}
                      onOpenChange={(open) => {
                        if (open) setSelected(date);
                      }}
                      trigger={
                        <button
                          type="button"
                          className="calendar-day-add"
                          aria-label={t("Add to {value0}", {
                            value0: format(day, "EEEE dd MMMM yyyy", {
                              locale: dateLocale(clientLocale()),
                            }),
                          })}
                        >
                          <span className="calendar-day-plus">
                            <Plus size={14} />
                          </span>
                        </button>
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      className="calendar-day-add"
                      aria-label={t("Show {value0}, {value1} events", {
                        value0: format(day, "EEEE dd MMMM yyyy", {
                          locale: dateLocale(clientLocale()),
                        }),
                        value1: items.length,
                      })}
                      onClick={() => setSelected(selected === date ? "" : date)}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={cn("day-number", date === today() && "is-today")}
                  >
                    {format(day, "d")}
                  </span>
                  <div className="day-events">
                    {items.slice(0, 2).map((item) => (
                      <button
                        key={item.id}
                        title={item.title}
                        className={cn(
                          "calendar-event",
                          item.kind === "invoice" ? "invoice-event" : "",
                          item.status === "done" && "done-event",
                        )}
                        onClick={() => openEntry(item)}
                      >
                        <span />
                        {item.kind === "invoice"
                          ? t("{value0} · invoice", {
                              value0: item.data.client,
                            })
                          : item.title}
                      </button>
                    ))}
                    {items.length > 2 && (
                      <button
                        className="calendar-more"
                        onClick={() => setSelected(date)}
                      >
                        +{items.length - 2} {t("more")}
                      </button>
                    )}
                  </div>
                  <span className="mobile-event-dots" aria-hidden="true">
                    {items.slice(0, 3).map((i) => (
                      <i key={i.id} />
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="calendar-legend">
            <span>
              <i className="legend-dot green" />
              {t("Reminders")}
            </span>
            <span>
              <i className="legend-dot amber" />
              {t("Invoices due")}
            </span>
            <span>{t("Choose a date to see its agenda")}</span>
          </div>
        </section>
        <section className="panel agenda-panel">
          <PanelHeading
            title={
              selected
                ? shortDate(selected, "dd MMMM")
                : t("This month’s agenda")
            }
            action={
              selected && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelected("")}
                >
                  {t("View month")}
                </Button>
              )
            }
          />
          <div className="agenda-filters">
            <Select
              label={t("Filter calendar events")}
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: "all", label: t("Everything") },
                { value: "event", label: t("Reminders") },
                { value: "invoice", label: t("Invoice due dates") },
              ]}
            />
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={showDone}
                onChange={(e) => setShowDone(e.target.checked)}
              />
              {t("Show completed")}
            </label>
          </div>
          <div className="agenda-list">
            {visible.map((event) => (
              <div className="agenda-item" key={event.id}>
                <div className="agenda-date">
                  {shortDate(event.date, "EEE, dd MMM")}
                  <span>
                    {event.kind === "invoice"
                      ? t("Payment due")
                      : String(event.data.time || t("All day"))}
                  </span>
                </div>
                <div className="agenda-body">
                  <div className="agenda-title">
                    {event.kind === "event" ? (
                      <CheckButton
                        disabled={!canEdit}
                        checked={event.status === "done"}
                        label={t(
                          event.status === "done"
                            ? "Reopen {name}"
                            : "Complete {name}",
                          { name: event.title },
                        )}
                        onClick={() =>
                          saveEntry(
                            {
                              ...event,
                              status:
                                event.status === "done" ? "pending" : "done",
                            },
                            event.id,
                          ).catch((e) =>
                            toast.error(e.message, { duration: Infinity }),
                          )
                        }
                      />
                    ) : (
                      <Receipt size={16} />
                    )}
                    <button
                      onClick={() => openEntry(event)}
                      className={
                        event.status === "done" ? "completed-text" : ""
                      }
                    >
                      {event.title}
                    </button>
                  </div>
                  <span className="category-badge">
                    {event.kind === "invoice"
                      ? money(event.amount, workspace.company?.currency)
                      : t(event.category)}
                  </span>
                  {event.data.recurrence !== "none" &&
                    Boolean(event.data.recurrence) && (
                      <small className="muted">
                        {t("Repeats")}
                        {t(String(event.data.recurrence))}
                      </small>
                    )}
                </div>
              </div>
            ))}
            {!visible.length && (
              <Empty
                title={t("A little breathing room")}
                description={
                  selected
                    ? t(
                        "Nothing planned for this date. Add a reminder to get ahead.",
                      )
                    : t("Nothing planned for this month.")
                }
                icon={<CalendarDays size={25} />}
                action={
                  <Button
                    variant="outline"
                    disabled={!canEdit}
                    onClick={() =>
                      createEntry("event", {
                        date: selected || format(month, "yyyy-MM-dd"),
                      })
                    }
                  >
                    <Plus size={15} />
                    {t("Add reminder")}
                  </Button>
                }
              />
            )}
          </div>
        </section>
      </div>
    </>
  );
}
