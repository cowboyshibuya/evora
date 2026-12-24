import { toast } from "sonner";
import { api } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";

/** Changes a company record, refreshes the workspace and confirms it. */
export function useCompanyApi() {
  const { workspace, reload } = useWorkspace();
  return async <T = { ok: boolean }>(
    method: "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    message?: string | ((result: T) => string),
  ) => {
    const result = await api<T>(
      path,
      { method, ...(body ? { body: JSON.stringify(body) } : {}) },
      workspace.company!.id,
    );
    await reload();
    if (message)
      toast.success(typeof message === "string" ? message : message(result));
    return result;
  };
}
export const showError = (error: unknown) =>
  toast.error((error as Error).message, { duration: Infinity });
