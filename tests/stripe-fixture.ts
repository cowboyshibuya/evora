/**
 * Stripe's answers, used ONLY by tests/vite.config.ts in place of the network.
 * Every customer and amount is invented. The app's own encryption, sync and
 * storage still run.
 */
import { fail } from "../src/server/http";

const DAY = 86400,
  now = Math.floor(Date.now() / 1000);
const subscription = (
  id: string,
  name: string,
  unit_amount: number | null,
  interval: string,
  startedDaysAgo: number,
) => ({
  id,
  status: "active",
  currency: "eur",
  customer: { id: `cus_${id}`, name },
  start_date: now - startedDaysAgo * DAY,
  trial_end: null,
  ended_at: null,
  current_period_start: now - 5 * DAY,
  items: {
    data: [
      {
        quantity: 1,
        price: { unit_amount, recurring: { interval, interval_count: 1 } },
      },
    ],
  },
});

const LISTS: Record<string, unknown[]> = {
  subscriptions: [
    subscription("sub_1", "Pebble Shop", 2000, "month", 100),
    subscription("sub_2", "Lantern Co", 20000, "year", 5),
    subscription("sub_3", "Metered Ltd", null, "month", 5),
  ],
  invoices: [
    {
      id: "in_1",
      subscription: "sub_2",
      created: now - 5 * DAY,
      total: 20000,
      total_excluding_tax: 20000,
      lines: {
        data: [
          {
            type: "subscription",
            proration: false,
            amount: 20000,
            period: { start: now - 5 * DAY, end: now + 360 * DAY },
          },
        ],
      },
    },
  ],
  refunds: [],
  payouts: [
    {
      id: "po_1",
      amount: 21700,
      currency: "eur",
      arrival_date: now - 2 * DAY,
      status: "paid",
    },
    {
      id: "po_2",
      amount: 1900,
      currency: "eur",
      arrival_date: now + 2 * DAY,
      status: "in_transit",
    },
  ],
  balance_transactions: [
    { id: "txn_1", type: "charge", amount: 22000, fee: 300 },
    { id: "txn_2", type: "payout", amount: -21700, fee: 0 },
  ],
};

export async function stripeList(key: string, resource: string) {
  if (key.endsWith("Refused"))
    fail(400, "Stripe did not accept this key. It may have been revoked.");
  return LISTS[resource];
}
