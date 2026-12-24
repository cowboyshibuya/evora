import { useMemo } from "react";
import { cashView } from "@/lib/cash-view";
import { useI18n } from "@/lib/i18n/react";
import { today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";

export function useCash() {
  const { locale } = useI18n(),
    { workspace } = useWorkspace(),
    date = today();
  return useMemo(() => cashView(workspace, date), [workspace, date, locale]);
}
