import {
  CERTAINTIES,
  FREQUENCIES,
  IMPORTANCE,
  PAYMENT_METHODS,
  SCOPES,
  TRANSACTION_CATEGORIES,
} from "./transaction-options";
import { DATE_FORMATS, IMPORT_FIELDS, IMPORT_MAX_ROWS } from "./import";
import { DEADLINE_STATUSES } from "./deadlines";
import { PLAN_MONTHS } from "./revenue";
import { z } from "zod";
import { CURRENCIES } from "./company-options";
import { websiteOrigin } from "./website";
const minor = z.number().int().min(-999999999999).max(999999999999);
export const companyInput = z.object({
  name: z.string().trim().min(2).max(120),
  industry: z.string().max(100).default(""),
  currency: z.enum(CURRENCIES).default("EUR"),
  country: z.string().max(80).default("Belgium"),
  email: z.union([z.email(), z.literal("")]).default(""),
  address: z.string().max(500).default(""),
  taxId: z.string().max(80).default(""),
  fiscalMonth: z.number().int().min(1).max(12).default(1),
});
const website = z
  .string()
  .max(500)
  .refine((value) => !value.trim() || websiteOrigin(value) !== null, {
    message: "Enter a public website, like cloudflare.com.",
  })
  .optional();
const profileFields = z
  .object({
    profileId: z.string().min(1).max(500).optional(),
    saveProfile: z.boolean().optional(),
    website,
  })
  .passthrough();
const contactFields = z
  .object({
    email: z.union([z.email(), z.literal("")]).optional(),
    transactionCategory: z.enum(TRANSACTION_CATEGORIES).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    taxId: z.string().max(80).optional(),
    website,
  })
  .passthrough();

export const entryInput = z
  .object({
    kind: z.enum([
      "transaction",
      "invoice",
      "event",
      "note",
      "contact",
      "document",
    ]),
    title: z.string().trim().min(1, "Enter a title.").max(240),
    date: z.iso.date(),
    amount: minor.default(0),
    category: z.string().max(100).default("General"),
    status: z.string().max(40).default(""),
    data: z.record(z.string(), z.unknown()).default({}),
    accountId: z.string().min(1).nullable().optional(),
    scope: z.enum(SCOPES).optional(),
    repeat: z
      .object({
        id: z.string().min(1).max(200).nullable(),
        frequency: z.enum(["none", ...FREQUENCIES]),
        endDate: z.iso.date().nullable(),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const fields = v.kind === "contact" ? contactFields : profileFields;
    const parsed = fields.safeParse(v.data);
    if (!parsed.success)
      for (const issue of parsed.error.issues)
        ctx.addIssue({
          code: "custom",
          message: issue.message,
          path: ["data", ...issue.path],
        });

    if (
      v.kind === "transaction" &&
      v.data.vat != null &&
      !(
        Number.isInteger(v.data.vat) &&
        Number(v.data.vat) >= 0 &&
        Number(v.data.vat) < Math.abs(v.amount)
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "VAT must be less than the amount it is part of.",
        path: ["data", "vat"],
      });
    if (
      v.repeat &&
      v.repeat.frequency !== "none" &&
      (v.kind !== "transaction" || v.scope === "transfer")
    )
      ctx.addIssue({
        code: "custom",
        message: "Only income and costs can repeat.",
        path: ["repeat"],
      });
    if (v.repeat?.endDate && v.repeat.endDate < v.date)
      ctx.addIssue({
        code: "custom",
        message: "The last date must be after the transaction.",
        path: ["repeat", "endDate"],
      });
    if (v.kind === "transaction" && v.amount === 0)
      ctx.addIssue({
        code: "custom",
        message: "Enter an amount greater than zero.",
        path: ["amount"],
      });
    if (
      v.kind === "event" &&
      v.data.recurrence &&
      !["none", "monthly", "yearly"].includes(String(v.data.recurrence))
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a supported repeat interval.",
        path: ["data"],
      });
    if (
      v.kind === "invoice" &&
      !["draft", "sent", "paid", "overdue"].includes(v.status)
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a valid invoice status.",
        path: ["status"],
      });
    if (v.kind === "event" && !["pending", "done"].includes(v.status))
      ctx.addIssue({
        code: "custom",
        message: "Choose a valid event status.",
        path: ["status"],
      });
    if (v.kind === "invoice" && v.amount < 0)
      ctx.addIssue({
        code: "custom",
        message: "Invoice amounts must be positive.",
        path: ["amount"],
      });
    if (
      v.kind === "invoice" &&
      (!v.data.client ||
        !v.data.number ||
        !Array.isArray(v.data.lines) ||
        !v.data.lines.length)
    )
      ctx.addIssue({
        code: "custom",
        message: "Add a client, invoice number and at least one line item.",
        path: ["data"],
      });
  });

const name = z.string().trim().min(1, "Enter a name.").max(240);
export const accountInput = z.object({
  name: name.max(80),
  openingBalance: minor,
  openingDate: z.iso.date(),
});
export const checkInput = z.object({ date: z.iso.date(), balance: minor });
export const classifyInput = z.object({
  ids: z.array(z.string().min(1).max(200)).min(1).max(IMPORT_MAX_ROWS),
  scope: z.enum(SCOPES),
  category: z.enum(TRANSACTION_CATEGORIES).optional(),
});
export const ruleInput = z.object({
  supplier: name,
  scope: z.enum(SCOPES).exclude(["unclear"]),
  category: z.enum(TRANSACTION_CATEGORIES),
});
const project = z.string().trim().max(100).default("");
export const billInput = z.object({
  supplier: name,
  amount: minor.positive("Enter an amount greater than zero."),
  frequency: z.enum(FREQUENCIES),
  nextDate: z.iso.date(),
  anchorDay: z.number().int().min(1).max(31),
  importance: z.enum(IMPORTANCE),
  scope: z.enum(SCOPES).exclude(["transfer"]),
  foreignCurrency: z.string().max(3).default(""),
  status: z.enum(["confirmed", "dismissed", "cancelled"]),
  direction: z.enum(["in", "out"]).default("out"),
  endDate: z.iso.date().nullable().default(null),
  project,
});
export const plannedInput = z
  .object({
    type: z.enum(["payout", "refund", "other"]),
    title: name,
    amount: minor.refine((n) => n !== 0, "Enter an amount."),
    date: z.iso.date(),
    certainty: z.enum(CERTAINTIES),
    project,
  })
  // Money that was only asked for is never certain or expected.
  .transform((item) =>
    item.type === "refund" ? { ...item, certainty: "possible" as const } : item,
  );
export const directorLoanInput = z.object({
  opening: minor.nullable(),
  date: z.iso.date().nullable(),
});
export const importInput = z.object({
  accountId: z.string().min(1),
  filename: z.string().max(240),
  rows: z
    .array(
      z.object({
        line: z.number().int(),
        title: name,
        reference: z.string().max(200).optional(),
        date: z.iso.date(),
        amount: minor.refine((n) => n !== 0, "An amount is zero."),
        category: z.enum(TRANSACTION_CATEGORIES),
        bankId: z.string().max(200),
        concern: z.string().max(200).optional(),
        wrongCurrency: z.boolean().optional(),
        original: z
          .object({
            currency: z.string().max(3).optional(),
            amount: minor.optional(),
            rate: z.string().max(40).optional(),
            fee: minor.optional(),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(IMPORT_MAX_ROWS),
  /** Choices for rows that need review, by line. Others are left out. */
  decisions: z.record(z.string(), z.enum(["add", "same", "skip"])),
});
export const presetInput = z.object({
  name: name.max(80),
  headers: z.array(z.string().max(200)).min(1).max(100),
  settings: z.object({
    mapping: z.partialRecord(
      z.enum(IMPORT_FIELDS.map((f) => f.key)),
      z.string().max(200),
    ),
    dateFormat: z.enum(["", ...DATE_FORMATS.map((f) => f.value)]),
    decimal: z.enum(["", ".", ","]),
    feeMode: z.enum(["", "included", "separate"]),
  }),
});
const positive = minor.positive("Enter an amount greater than zero.");
export const planInput = z
  .object({
    customer: name,
    startDate: z.iso.date(),
    endDate: z.iso.date().nullable(),
    prices: z
      .array(
        z.object({
          from: z.iso.date(),
          amount: positive,
          months: z.number().refine((n) => PLAN_MONTHS.includes(n)),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((p) => !p.endDate || p.endDate > p.startDate, {
    message: "The end date must be after the start date.",
  })
  .refine(
    (p) =>
      p.prices[0].from === p.startDate &&
      p.prices.every((price, i) => !i || price.from > p.prices[i - 1].from),
    { message: "Prices must start with the plan and follow in date order." },
  );
export const taxReserveInput = z.object({
  amount: minor.nonnegative("Tax set aside cannot be negative.").nullable(),
  date: z.iso.date(),
});
const period = z.number().int().min(1).max(365);
export const spendingRulesInput = z.object({
  payout: z.object({ on: z.boolean(), days: period }),
  training: z.object({ on: z.boolean(), months: period }),
  salary: z.object({
    on: z.boolean(),
    amount: positive,
    months: period.max(60),
  }),
  personal: z.object({ on: z.boolean() }),
});
export const stripeKeyInput = z.object({
  key: z
    .string()
    .trim()
    .max(300)
    .regex(
      /^rk_(live|test)_[A-Za-z0-9]+$/,
      "Use a restricted key. It starts with rk_live_ or rk_test_. A secret key could move money, so Evora refuses it.",
    ),
});
export const monthInput = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Choose a month.");
export const receiptInput = z.object({
  documentId: z.string().min(1).max(200).nullable(),
  notNeeded: z.boolean(),
});
export const deadlineInput = z.object({
  title: name,
  date: z.iso.date(),
  status: z.enum(DEADLINE_STATUSES),
  note: z.string().max(1000),
  documentId: z.string().min(1).max(200).nullable(),
});
export const tokenInput = z.object({ name: name.max(80) });
