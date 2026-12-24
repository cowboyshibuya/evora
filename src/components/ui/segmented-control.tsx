import { t, useI18n } from "@/lib/i18n/react";
import { useId } from "react";

/** One choice out of two or three short options, all of them in view. */
export function SegmentedControl({
  value,
  onValueChange,
  options,
  label,
  disabled,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  label: string;
  disabled?: boolean;
}) {
  useI18n();
  const name = useId();
  return (
    <div className="segmented-control" role="radiogroup" aria-label={t(label)}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => onValueChange(option.value)}
          />
          {t(option.label)}
        </label>
      ))}
    </div>
  );
}
