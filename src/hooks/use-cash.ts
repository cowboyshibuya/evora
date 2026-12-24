import { useMemo } from "react";
import { cashView } from "@/lib/cash-view";
import { today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";

export function useCash() {
  const { workspace } = useWorkspace(),
    date = today();
  return useMemo(() => cashView(workspace, date), [workspace, date]);
}
