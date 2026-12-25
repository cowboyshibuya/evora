import { useMemo } from "react";
import { profileLogos } from "@/lib/profiles";
import { useWorkspace } from "@/lib/workspace-context";

/** Returns a lookup from a linked profile or company name to its logo. */
export function useProfileLogo() {
  const { workspace } = useWorkspace(),
    { entries, company } = workspace;
  return useMemo(
    () => profileLogos(entries, company?.id ?? ""),
    [entries, company?.id],
  );
}
