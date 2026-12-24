import { shortDate } from "@/lib/utils";
import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import {
  addMonths,
  endOfMonth,
  endOfQuarter,
  endOfYear,
  format,
  startOfMonth,
  startOfQuarter,
  startOfYear,
} from "date-fns";
import { Button } from "./ui/button";
import { Dropdown, DropdownItem, DropdownSeparator } from "./ui/dropdown-menu";
import { Dialog } from "./ui/dialog";
import { Field, Input } from "./ui/input";

export function periodLabel(period: {
  label: string;
  from: string;
  to: string;
}) {
  return period.label === "Custom period"
    ? `${shortDate(period.from, "dd MMM")} – ${shortDate(period.to, "dd MMM yyyy")}`
    : t(period.label);
}
export function usePeriod() {
  const [period, setPeriod] = useState({
    label: "This month",
    from: format(startOfMonth(new Date()), "yyyy-MM-dd"),
    to: format(endOfMonth(new Date()), "yyyy-MM-dd"),
  });
  return { period, setPeriod };
}
export function PeriodPicker({
  period,
  onChange,
}: {
  period: { label: string; from: string; to: string };
  onChange: (value: { label: string; from: string; to: string }) => void;
}) {
  useI18n();
  const [custom, setCustom] = useState(false),
    [from, setFrom] = useState(period.from),
    [to, setTo] = useState(period.to),
    now = new Date();
  const options = [
    { label: "This month", start: startOfMonth(now), end: endOfMonth(now) },
    {
      label: "Last month",
      start: startOfMonth(addMonths(now, -1)),
      end: endOfMonth(addMonths(now, -1)),
    },
    {
      label: "This quarter",
      start: startOfQuarter(now),
      end: endOfQuarter(now),
    },
    { label: "This year", start: startOfYear(now), end: endOfYear(now) },
  ];
  return (
    <>
      <Dropdown
        trigger={
          <Button variant="outline" className="period-button">
            <CalendarDays size={15} />
            {periodLabel(period)}
            <ChevronDown size={14} />
          </Button>
        }
      >
        {options.map((o) => (
          <DropdownItem
            key={t(o.label)}
            onSelect={() =>
              onChange({
                label: o.label,
                from: format(o.start, "yyyy-MM-dd"),
                to: format(o.end, "yyyy-MM-dd"),
              })
            }
          >
            {t(o.label)}
            {period.label === o.label && (
              <Check size={14} className="ml-auto" />
            )}
          </DropdownItem>
        ))}
        <DropdownItem
          onSelect={() => onChange({ label: "All time", from: "", to: "" })}
        >
          {t("All time")}
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem onSelect={() => setCustom(true)}>
          {t("Custom period…")}
        </DropdownItem>
      </Dropdown>
      <Dialog
        open={custom}
        onOpenChange={setCustom}
        title={t("Choose a period")}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onChange({
              label: "Custom period",
              from,
              to,
            });
            setCustom(false);
          }}
        >
          <div className="dialog-body form-grid">
            <Field label={t("From")}>
              <Input
                type="date"
                required
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label={t("To")}>
              <Input
                type="date"
                min={from}
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
          <div className="dialog-footer">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCustom(false)}
            >
              {t("Cancel")}
            </Button>
            <Button type="submit">{t("Apply period")}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
