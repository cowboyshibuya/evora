import { t, useI18n, plural } from "@/lib/i18n/react";
import { useMemo, useState } from "react";
import { FolderKanban, Plus } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { sumOf } from "@/lib/cash-view";
import type { ForecastItem } from "@/lib/forecast";
import { projectTotals, upcomingView } from "@/lib/upcoming";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { Empty, PageHeader, PanelHeading } from "./common";
import { ExpectedTable, PlannedForm } from "./expected-money";
import { Figure } from "./figure";
import { SummaryStrip } from "./summary-strip";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Select } from "./ui/select";
import { Tabs } from "./ui/tabs";

const lines = (items: ForecastItem[]) =>
  items.map((i) => ({
    label: i.title,
    amount: i.amount,
    note: `${shortDate(i.date)} · ${t(i.certainty)}`,
  }));
const estimate = (label: string, formula: string, items: ForecastItem[]) => ({
  ...sumOf(label, formula, [], lines(items)),
  basis: "estimate" as const,
});

export function Upcoming() {
  const { locale } = useI18n();
  const { workspace, canEdit } = useWorkspace(),
    currency = workspace.company?.currency,
    [days, setDays] = useState("90"),
    [tab, setTab] = useState("all"),
    [adding, setAdding] = useState(false);
  const view = useMemo(
      () => upcomingView(workspace, today(), Number(days)),
      [workspace, days, locale],
    ),
    projects = useMemo(
      () => projectTotals(workspace, today()),
      [workspace, locale],
    );
  const months = view.months
    .map((m) => ({
      ...m,
      items: m.items.filter(
        (i) => tab === "all" || (tab === "in" ? i.amount > 0 : i.amount < 0),
      ),
    }))
    .filter((m) => m.items.length);
  return (
    <>
      <PageHeader
        title={t("Upcoming money")}
        actions={
          <>
            <Select
              className="compact-select"
              label={t("How far ahead")}
              value={days}
              onValueChange={setDays}
              options={[
                { value: "30", label: t("Next 30 days") },
                { value: "90", label: t("Next 90 days") },
                { value: "365", label: t("Next 12 months") },
              ]}
            />
            <Button disabled={!canEdit} onClick={() => setAdding(true)}>
              <Plus size={16} />
              {t("Add expected money")}
            </Button>
          </>
        }
      />
      <SummaryStrip
        currency={currency}
        items={[
          {
            label: t("Expected in"),
            amount: view.in,
            tone: "income",
            explanation: estimate(
              t("Expected in"),
              t("Certain and expected money in. Possible items are left out."),
              view.moneyIn,
            ),
          },
          {
            label: t("Expected out"),
            amount: view.out,
            explanation: estimate(
              t("Expected out"),
              t("Certain and expected money out. Possible items are left out."),
              view.moneyOut,
            ),
          },
          {
            label: t("Difference"),
            amount: view.net,
            explanation: estimate(
              t("Difference"),
              t("Expected in − expected out."),
              [...view.moneyIn, ...view.moneyOut],
            ),
          },
        ]}
      />
      <div className="table-top cash-section">
        <Tabs
          label={t("Direction")}
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "all", label: t("All") },
            { value: "in", label: t("Money in") },
            { value: "out", label: t("Money out") },
          ]}
        />
      </div>
      <div id="filter-results" role="tabpanel" aria-label={t("Upcoming money")}>
        {months.map((m) => {
          const name = shortDate(`${m.month}-01`, "MMMM yyyy");
          return (
            <section
              key={m.month}
              className="panel full-table-panel cash-section"
              aria-label={name}
            >
              <PanelHeading title={name} />
              <p className="panel-note">
                {t("{amount} in, {amount2} out.", {
                  amount: money(m.in, currency),
                  amount2: money(m.out, currency),
                })}
                {m.end &&
                  " " +
                    t("The bank would show about {amount} on {date}.", {
                      amount: money(m.end.balance, currency),
                      date: shortDate(m.end.date),
                    })}
                {m.possible.length > 0 &&
                  " " +
                    plural(
                      m.possible.length,
                      "{count} possible item is not counted.",
                      "{count} possible items are not counted.",
                    )}
              </p>
              <ExpectedTable items={m.items} />
            </section>
          );
        })}
        {!months.length && (
          <section className="panel cash-section">
            <ExpectedTable items={[]} />
          </section>
        )}
      </div>
      <p className="page-note">
        {t(
          "To make something repeat, open the transaction and choose how often. See them all in ",
        )}
        <Link className="text-link" to="/$page" params={{ page: "bills" }}>
          {t("Repeating payments")}
        </Link>
        {t(
          ". Evora never records a payment by itself: it stays here until you import or record it.",
        )}
      </p>
      <section
        className="panel full-table-panel cash-section"
        aria-label={t("Projects")}
      >
        <PanelHeading title={t("Projects")} />
        {projects.length ? (
          <>
            <p className="panel-note">
              {t(
                "Everything recorded so far, and what is expected in the next 12 months.",
              )}
            </p>
            <DataTable
              rows={projects}
              rowKey={(p) => p.name}
              columns={[
                {
                  id: "name",
                  header: t("Project"),
                  cell: (p) => <strong>{p.name}</strong>,
                },
                ...(
                  [
                    ["received", t("Received")],
                    ["toReceive", t("Still to come in")],
                    ["spent", t("Spent")],
                    ["toSpend", t("Still to pay")],
                  ] as const
                ).map(([key, header]) => ({
                  id: key,
                  header,
                  cell: (p: (typeof projects)[number]) =>
                    money(p[key], currency),
                  align: "right" as const,
                  cellClassName: "right",
                })),
                {
                  id: "result",
                  header: t("Expected result"),
                  cell: (p) => (
                    <Figure
                      amount={p.result}
                      currency={currency}
                      explanation={{
                        ...sumOf(
                          t("Expected result of {name}", { name: p.name }),
                          t(
                            "Received − spent + still to come in − still to pay. Possible items are left out.",
                          ),
                          p.entries,
                          lines(
                            p.items.filter((i) => i.certainty !== "possible"),
                          ),
                        ),
                        basis: "estimate",
                      }}
                    />
                  ),
                  align: "right",
                  cellClassName: "right",
                },
              ]}
            />
          </>
        ) : (
          <Empty
            icon={<FolderKanban size={24} />}
            title={t("No projects")}
            description={t(
              "Type a project name on a transaction, an invoice or expected money, and its total appears here.",
            )}
          />
        )}
      </section>
      {adding && <PlannedForm onClose={() => setAdding(false)} />}
    </>
  );
}
