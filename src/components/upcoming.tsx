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
    note: `${shortDate(i.date)} · ${i.certainty}`,
  }));
const estimate = (label: string, formula: string, items: ForecastItem[]) => ({
  ...sumOf(label, formula, [], lines(items)),
  basis: "estimate" as const,
});

export function Upcoming() {
  const { workspace, canEdit } = useWorkspace(),
    currency = workspace.company?.currency,
    [days, setDays] = useState("90"),
    [tab, setTab] = useState("all"),
    [adding, setAdding] = useState(false);
  const view = useMemo(
      () => upcomingView(workspace, today(), Number(days)),
      [workspace, days],
    ),
    projects = useMemo(() => projectTotals(workspace, today()), [workspace]);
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
        title="Upcoming money"
        actions={
          <>
            <Select
              className="compact-select"
              label="How far ahead"
              value={days}
              onValueChange={setDays}
              options={[
                { value: "30", label: "Next 30 days" },
                { value: "90", label: "Next 90 days" },
                { value: "365", label: "Next 12 months" },
              ]}
            />
            <Button disabled={!canEdit} onClick={() => setAdding(true)}>
              <Plus size={16} />
              Add expected money
            </Button>
          </>
        }
      />
      <SummaryStrip
        currency={currency}
        items={[
          {
            label: "Expected in",
            amount: view.in,
            tone: "income",
            explanation: estimate(
              "Expected in",
              "Certain and expected money in. Possible items are left out.",
              view.moneyIn,
            ),
          },
          {
            label: "Expected out",
            amount: view.out,
            explanation: estimate(
              "Expected out",
              "Certain and expected money out. Possible items are left out.",
              view.moneyOut,
            ),
          },
          {
            label: "Difference",
            amount: view.net,
            explanation: estimate("Difference", "Expected in − expected out.", [
              ...view.moneyIn,
              ...view.moneyOut,
            ]),
          },
        ]}
      />
      <div className="table-top cash-section">
        <Tabs
          label="Direction"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "all", label: "All" },
            { value: "in", label: "Money in" },
            { value: "out", label: "Money out" },
          ]}
        />
      </div>
      <div id="filter-results" role="tabpanel" aria-label="Upcoming money">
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
                {money(m.in, currency)} in, {money(m.out, currency)} out.
                {m.end &&
                  ` The bank would show about ${money(m.end.balance, currency)} on ${shortDate(m.end.date)}.`}
                {m.possible.length > 0 &&
                  ` ${m.possible.length} possible ${m.possible.length === 1 ? "item is" : "items are"} not counted.`}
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
        To make something repeat, open the transaction and choose how often. See
        them all in{" "}
        <Link className="text-link" to="/$page" params={{ page: "bills" }}>
          Repeating payments
        </Link>
        . Evora never records a payment by itself: it stays here until you
        import or record it.
      </p>
      <section
        className="panel full-table-panel cash-section"
        aria-label="Projects"
      >
        <PanelHeading title="Projects" />
        {projects.length ? (
          <>
            <p className="panel-note">
              Everything recorded so far, and what is expected in the next 12
              months.
            </p>
            <DataTable
              rows={projects}
              rowKey={(p) => p.name}
              columns={[
                {
                  id: "name",
                  header: "Project",
                  cell: (p) => <strong>{p.name}</strong>,
                },
                ...(
                  [
                    ["received", "Received"],
                    ["toReceive", "Still to come in"],
                    ["spent", "Spent"],
                    ["toSpend", "Still to pay"],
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
                  header: "Expected result",
                  cell: (p) => (
                    <Figure
                      amount={p.result}
                      currency={currency}
                      explanation={{
                        ...sumOf(
                          `Expected result of ${p.name}`,
                          "Received − spent + still to come in − still to pay. Possible items are left out.",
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
            title="No projects"
            description="Type a project name on a transaction, an invoice or expected money, and its total appears here."
          />
        )}
      </section>
      {adding && <PlannedForm onClose={() => setAdding(false)} />}
    </>
  );
}
