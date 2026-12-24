import { expect, type BrowserContext } from "@playwright/test";
import type { Workspace } from "../src/lib/types";

export const iso = (days = 0) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export async function company(context: BrowserContext, name = "Test Company") {
  const response = await context.request.post("/api/companies", {
    data: { name, currency: "EUR", country: "Ireland" },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const id = (await response.json()).id as string;
  const send = (method: string, path: string, data?: unknown) =>
    context.request.fetch(`/api/${path}?company=${id}`, { method, data });
  return {
    id,
    send,
    ok: async (method: string, path: string, data?: unknown) => {
      const result = await send(method, path, data);
      expect(result.ok(), `${path}: ${await result.text()}`).toBeTruthy();
      return result.json();
    },
    workspace: async (): Promise<Workspace> =>
      (await context.request.get(`/api/workspace?company=${id}`)).json(),
  };
}
