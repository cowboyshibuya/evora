import { t, useI18n, plural } from "@/lib/i18n/react";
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
  useI18n();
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
    <section
      className="panel classify-panel"
      aria-label={t("Unclear transactions")}
    >
      <PanelHeading
        title={plural(
          count,
          "{count} unclear transaction to classify",
          "{count} unclear transactions to classify",
        )}
      />
      <p className="panel-note">
        {t(
          "They count in your bank balance, but not in business costs, until you say what they are.",
        )}
      </p>
      {groups.slice(0, shown).map((group) => (
        <div className="classify-row" key={group.key}>
          <div>
            <strong>{group.supplier}</strong>
            <small>
              {plural(
                group.entries.length,
                "{count} transaction",
                "{count} transactions",
              )}{" "}
              ·{" "}
              <Figure
                amount={group.total}
                currency={workspace.company?.currency}
                explanation={sumOf(
                  group.supplier,
                  t("The sum of the unclear transactions from this supplier."),
                  group.entries,
                )}
              />
            </small>
          </div>
          <Select
            label={t("Category for {supplier}", { supplier: group.supplier })}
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
                aria-label={`${group.supplier}: ${t(o.label)}`}
                onClick={() => classify(group, o.value)}
              >
                {o.value === "transfer" ? t("Transfer") : t(o.label)}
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
          {t("Show {count} more suppliers", { count: groups.length - shown })}
        </Button>
      )}
    </section>
  );
}

export function RulesPanel() {
  useI18n();
  const { workspace, canEdit } = useWorkspace(),
    send = useCompanyApi();
  if (!workspace.rules.length) return null;
  return (
    <section className="panel classify-panel" aria-label={t("Supplier rules")}>
      <PanelHeading title={t("Supplier rules")} />
      {workspace.rules.map((rule) => (
        <div className="statement-row" key={rule.id}>
          <span>
            {rule.supplier}
            <small>
              {t("Always {label} · {group}", {
                label: t(
                  SCOPE_OPTIONS.find((o) => o.value === rule.scope)!.label,
                ).toLowerCase(),
                group: t(rule.category),
              })}
            </small>
          </span>
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("Delete the rule for {supplier}", {
                supplier: rule.supplier,
              })}
              onClick={() =>
                send(
                  "DELETE",
                  `rules/${rule.id}`,
                  undefined,
                  t("Rule deleted. Past transactions stay as they are."),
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
