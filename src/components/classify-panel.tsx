import { useState } from "react";
import { X } from "lucide-react";
import { unclearSuppliers } from "@/lib/classification";
import { sumOf } from "@/lib/cash-view";
import {
  SCOPE_OPTIONS,
  TRANSACTION_CATEGORIES,
} from "@/lib/transaction-options";
import type { Scope } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { PanelHeading } from "./common";
import { Figure } from "./figure";
import { Button } from "./ui/button";
import { Select } from "./ui/select";

const PAGE = 8;

/** Unclear transactions, one supplier at a time, largest first. */
export function ClassifyPanel() {
  const { workspace, canEdit, offerRule } = useWorkspace(),
    send = useCompanyApi(),
    [categories, setCategories] = useState<Record<string, string>>({}),
    [shown, setShown] = useState(PAGE),
    [busy, setBusy] = useState("");
  const groups = unclearSuppliers(workspace.entries),
    count = groups.reduce((s, g) => s + g.entries.length, 0);
  if (!groups.length || !canEdit) return null;
  const classify = async (group: (typeof groups)[number], scope: Scope) => {
    const category =
      categories[group.key] || group.entries[0].category || "Uncategorised";
    setBusy(group.key);
    try {
      await send("POST", "classify", {
        ids: group.entries.map((e) => e.id),
        scope,
        category,
      });
      offerRule({ supplier: group.supplier, scope, category });
    } catch (e) {
      showError(e);
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="panel classify-panel" aria-label="Unclear transactions">
      <PanelHeading
        title={`${count} unclear ${count === 1 ? "transaction" : "transactions"} to classify`}
      />
      <p className="panel-note">
        They count in your bank balance, but not in business costs, until you
        say what they are.
      </p>
      {groups.slice(0, shown).map((group) => (
        <div className="classify-row" key={group.key}>
          <div>
            <strong>{group.supplier}</strong>
            <small>
              {group.entries.length}{" "}
              {group.entries.length === 1 ? "transaction" : "transactions"} ·{" "}
              <Figure
                amount={group.total}
                currency={workspace.company?.currency}
                explanation={sumOf(
                  group.supplier,
                  "The sum of the unclear transactions from this supplier.",
                  group.entries,
                )}
              />
            </small>
          </div>
          <Select
            label={`Category for ${group.supplier}`}
            value={categories[group.key] || group.entries[0].category}
            onValueChange={(value) =>
              setCategories((c) => ({ ...c, [group.key]: value }))
            }
            options={TRANSACTION_CATEGORIES}
          />
          <div className="classify-actions">
            {SCOPE_OPTIONS.filter((o) => o.value !== "unclear").map((o) => (
              <Button
                key={o.value}
                size="sm"
                variant="outline"
                disabled={busy === group.key}
                aria-label={`${group.supplier}: ${o.label}`}
                onClick={() => classify(group, o.value)}
              >
                {o.value === "transfer" ? "Transfer" : o.label}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {groups.length > shown && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShown(shown + PAGE * 3)}
        >
          Show {groups.length - shown} more suppliers
        </Button>
      )}
    </section>
  );
}

export function RulesPanel() {
  const { workspace, canEdit } = useWorkspace(),
    send = useCompanyApi();
  if (!workspace.rules.length) return null;
  return (
    <section className="panel classify-panel" aria-label="Supplier rules">
      <PanelHeading title="Supplier rules" />
      {workspace.rules.map((rule) => (
        <div className="statement-row" key={rule.id}>
          <span>
            {rule.supplier}
            <small>
              Always{" "}
              {SCOPE_OPTIONS.find(
                (o) => o.value === rule.scope,
              )!.label.toLowerCase()}{" "}
              · {rule.category}
            </small>
          </span>
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete the rule for ${rule.supplier}`}
              onClick={() =>
                send(
                  "DELETE",
                  `rules/${rule.id}`,
                  undefined,
                  "Rule deleted. Past transactions stay as they are.",
                ).catch(showError)
              }
            >
              <X size={15} />
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}
