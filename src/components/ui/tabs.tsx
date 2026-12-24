import { t, useI18n } from "@/lib/i18n/react";
import * as Primitive from "@radix-ui/react-tabs";
export function Tabs({
  value,
  onValueChange,
  items,
  label,
  panelId = "filter-results",
}: {
  value: string;
  onValueChange: (value: string) => void;
  items: { value: string; label: string; count?: number }[];
  label: string;
  /** The panel these tabs control, when the page has another one. */
  panelId?: string;
}) {
  useI18n();
  return (
    <Primitive.Root value={value} onValueChange={onValueChange}>
      <Primitive.List className="tabs" aria-label={t(label)}>
        {items.map((item) => (
          <Primitive.Trigger
            aria-controls={panelId}
            className="tab"
            key={item.value}
            value={item.value}
          >
            {t(item.label)}
            {item.count !== undefined && (
              <span className="tab-count">{item.count}</span>
            )}
          </Primitive.Trigger>
        ))}
      </Primitive.List>
    </Primitive.Root>
  );
}
