import { STRIPE_VERSION } from "../lib/stripe";
import { fail } from "./http";

const MAX_PAGES = 20;

/**
 * Reads a whole Stripe list. This is the app's only contact with Stripe and it
 * only ever sends GET, so it cannot move money or change a customer.
 */
export async function stripeList<T extends { id: string }>(
  key: string,
  resource: string,
  params: Record<string, string> = {},
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({ limit: "100", ...params });
    if (items.length) query.set("starting_after", items.at(-1)!.id);
    const response = await fetch(
      `https://api.stripe.com/v1/${resource}?${query}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          "Stripe-Version": STRIPE_VERSION,
        },
      },
    );
    if (response.status === 401)
      fail(400, "Stripe did not accept this key. It may have been revoked.");
    if (response.status === 403)
      fail(
        400,
        `This Stripe key may not read ${resource.replaceAll("_", " ")}. Turn on Read for it in Stripe.`,
      );
    if (!response.ok)
      fail(502, "Stripe could not be read right now. Try again later.");
    const body = (await response.json()) as { data: T[]; has_more: boolean };
    items.push(...body.data);
    if (!body.has_more) return items;
  }
  // A partial list would give a wrong total, so nothing is saved.
  return fail(400, `There are too many ${resource} in Stripe to read at once.`);
}
