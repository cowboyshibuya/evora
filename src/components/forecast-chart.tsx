import { t, useI18n } from "@/lib/i18n/react";
import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Forecast } from "@/lib/forecast";
import { longDate } from "@/lib/cash-view";
import { money, shortDate } from "@/lib/utils";
import { HalftoneFill } from "./halftone";
import { axisTick, axisMoney, chartTooltip } from "./cash-flow-chart";

export function ForecastChart({
  forecast,
  currency,
}: {
  forecast: Forecast;
  currency?: string;
}) {
  useI18n();
  const pattern = useId().replaceAll(":", "");
  const { days, lowest } = forecast;
  return (
    <div
      className="cashflow-chart"
      role="img"
      aria-label={t(
        "Projected balance for {count} days. It starts at {amount}, is lowest at {amount2} on {date} and ends at {amount3}.",
        {
          count: days.length - 1,
          amount: money(days[0].balance, currency),
          amount2: money(lowest.balance, currency),
          date: longDate(lowest.date),
          amount3: money(days.at(-1)!.balance, currency),
        },
      )}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={days.map((d) => ({ date: d.date, balance: d.balance / 100 }))}
          margin={{ left: 0, right: 12, top: 12, bottom: 0 }}
        >
          <HalftoneFill id={pattern} />
          <CartesianGrid vertical={false} stroke="var(--border-soft)" />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tick={axisTick}
            minTickGap={40}
            tickFormatter={(date) => shortDate(date, "d MMM")}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={axisTick}
            width={52}
            tickFormatter={axisMoney}
          />
          <Tooltip
            {...chartTooltip}
            labelFormatter={(date) => longDate(String(date))}
            formatter={(value) => [
              money(Math.round(Number(value) * 100), currency),
              t("Projected balance"),
            ]}
          />
          <ReferenceLine y={0} stroke="var(--destructive)" />
          <Area
            isAnimationActive={false}
            type="stepAfter"
            dataKey="balance"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill={`url(#${pattern})`}
          />
          <ReferenceDot
            x={lowest.date}
            y={lowest.balance / 100}
            r={5}
            fill="var(--card)"
            stroke="var(--foreground)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
