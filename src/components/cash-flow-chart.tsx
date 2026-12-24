import { t, useI18n } from "@/lib/i18n/react";
import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { monthlySeries } from "@/lib/finance";
import type { Entry } from "@/lib/types";
import { money } from "@/lib/utils";
import { HalftoneFill } from "./halftone";

export const axisTick = { fill: "var(--muted-foreground)", fontSize: 12 };
/** Whole thousands for large values, plain amounts for small ones. */
export const axisMoney = (value: number) =>
  Math.abs(value) >= 1000
    ? `${Math.round(value / 100) / 10}k`
    : String(Math.round(value * 100) / 100);
export const chartTooltip = {
  cursor: { stroke: "var(--border)" },
  contentStyle: {
    borderRadius: 12,
    background: "var(--card)",
    color: "var(--foreground)",
    border: "1px solid var(--border)",
    fontSize: 12,
  },
};

export function CashFlowChart({
  entries,
  currency,
  months = 6,
  variant = "overview",
}: {
  entries: Entry[];
  currency?: string;
  months?: number;
  variant?: "overview" | "report";
}) {
  useI18n();
  const pattern = useId().replaceAll(":", "");
  const report = variant === "report";
  return (
    <div
      className={report ? "report-chart" : "cashflow-chart"}
      role="img"
      aria-label={t(
        "Cash flow over the last {months} months. Business income and costs by month. Months without transactions are left blank.",
        { months },
      )}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={monthlySeries(entries, months)}
          margin={
            report
              ? { top: 15, right: 10, left: -15, bottom: 10 }
              : { left: -18, right: 8, top: 12, bottom: 0 }
          }
        >
          <HalftoneFill id={pattern} />
          <CartesianGrid vertical={false} stroke="var(--border-soft)" />
          <XAxis
            dataKey="month"
            axisLine={false}
            tickLine={false}
            tick={axisTick}
            dy={report ? 0 : 8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={axisTick}
            tickFormatter={axisMoney}
            tickCount={4}
          />
          <Tooltip
            {...chartTooltip}
            formatter={(value, name) => [
              money(Math.round(Number(value) * 100), currency),
              name === "income" ? t("Business income") : t("Business costs"),
            ]}
          />
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="expenses"
            stroke="var(--chart-2)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            fill="transparent"
            dot={false}
          />
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="income"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill={`url(#${pattern})`}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
