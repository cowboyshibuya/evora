import { t, useI18n } from "@/lib/i18n/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type { Explanation } from "@/lib/cash-view";
import { Figure } from "./figure";

const summaryVariants = cva("summary-strip", {
  variants: { columns: { three: "", four: "four" } },
  defaultVariants: { columns: "three" },
});
interface SummaryItem {
  label: string;
  /** Null when it is not known. */
  amount: number | null;
  explanation: Explanation;
  tone?: "income" | "danger";
}
export function SummaryStrip({
  items,
  currency,
  columns,
}: { items: SummaryItem[]; currency?: string } & VariantProps<
  typeof summaryVariants
>) {
  useI18n();
  return (
    <div className={cn(summaryVariants({ columns }))}>
      {items.map(({ label, amount, explanation, tone }) => (
        <div key={label}>
          <span>{t(label)}</span>
          <strong className={tone}>
            <Figure
              amount={amount}
              currency={currency}
              explanation={explanation}
            />
          </strong>
        </div>
      ))}
    </div>
  );
}
