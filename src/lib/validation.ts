import {
  CERTAINTIES,
  FREQUENCIES,
  IMPORTANCE,
  PAYMENT_METHODS,
  SCOPES,
  TRANSACTION_CATEGORIES,
} from "./transaction-options";
import { DATE_FORMATS, IMPORT_FIELDS, IMPORT_MAX_ROWS } from "./import";
import { z } from "zod";
import { CURRENCIES } from "./company-options";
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
const profileFields = z
  .object({
    profileId: z.string().min(1).max(500).optional(),
    saveProfile: z.boolean().optional(),
  })
  .passthrough();
const contactFields = z
  .object({
    email: z.union([z.email(), z.literal("")]).optional(),
    transactionCategory: z.enum(TRANSACTION_CATEGORIES).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    taxId: z.string().max(80).optional(),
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
});
export const plannedInput = z
  .object({
    type: z.enum(["payout", "refund", "other"]),
    title: name,
    amount: minor.refine((n) => n !== 0, "Enter an amount."),
    date: z.iso.date(),
    certainty: z.enum(CERTAINTIES),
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
