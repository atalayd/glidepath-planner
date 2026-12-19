import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
} from "firebase/firestore";
import { z } from "zod";

export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const centsSchema = z.number().int().nonnegative();
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nextDueSchema = z.object({ date: isoDateSchema, amountCents: centsSchema });
/**
 * Free-form account label ("my", "joint", "main checking", …). The literal
 * "card" is special: that expense is charged to a credit card and therefore
 * excluded from cash outflow (see toPlan). Free text
 * until it is linked to an Account.
 */
export const paidFromSchema = z.string().min(1).nullable();
export const strategySchema = z.enum(["deadline-first", "manual"]);

/**
 * A promo lot: one purchase (or balance chunk) on a store card with its own
 * 0% window. Cards without lots behave as a single implicit lot spanning the
 * whole balance with the card-level promo window.
 */
export const lotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  principalCents: centsSchema,
  promoStartMonth: yearMonthSchema.nullable(),
  promoEndMonth: yearMonthSchema.nullable(),
  deferredInterest: z.boolean(),
  tagIds: z.array(z.string()),
});

export const debtSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["card", "loan"]),
  owner: z.string().min(1),
  balanceCents: centsSchema,
  /** 0 = unknown/no limit. */
  limitCents: centsSchema,
  /** Bookkeeping only — how long the 0% window was. */
  promoStartMonth: yearMonthSchema.nullable().optional(),
  promoEndMonth: yearMonthSchema.nullable(),
  /** Stored for later; v1 does no interest math. */
  apr: z.number().nullable(),
  deferredInterest: z.boolean(),
  paymentCents: centsSchema,
  paidFrom: paidFromSchema,
  dueDay: z.number().int().min(1).max(31).nullable(),
  active: z.boolean(),
  /** Loans only: months the payment runs (inclusive); null = open-ended. */
  startMonth: yearMonthSchema.nullable().optional(),
  endMonth: yearMonthSchema.nullable().optional(),
  /** Per-purchase promo windows; empty/absent = single implicit lot. */
  lots: z.array(lotSchema).optional(),
  /** Linked account for Plaid balance sync (Phase B). */
  accountId: z.string().nullable().optional(),
  /** Account the payment leaves from (payment calendar). */
  payFromAccountId: z.string().nullable().optional(),
  /** Next payment when it differs from the usual amount or day. */
  nextDue: nextDueSchema.nullable().optional(),
  /** Inactive (pay-in-full) cards: typical monthly statement. */
  typicalStatementCents: centsSchema.nullable().optional(),
  createdAt: z.number(),
});

export const incomeSchema = z.object({
  name: z.string().min(1),
  amountCents: centsSchema,
  dueDay: z.number().int().min(1).max(31).nullable(),
  depositAccountId: z.string().nullable().optional(),
  nextDue: nextDueSchema.nullable().optional(),
  createdAt: z.number(),
});

export const expenseSchema = z.object({
  name: z.string().min(1),
  amountCents: centsSchema,
  category: z.string().min(1),
  paidFrom: paidFromSchema,
  dueDay: z.number().int().min(1).max(31).nullable(),
  /** Drag-to-reorder position within the category; absent = createdAt order. */
  sortIndex: z.number().optional(),
  payFromAccountId: z.string().nullable().optional(),
  createdAt: z.number(),
});

export const tagSchema = z.object({
  name: z.string().min(1),
  /** Chip color slot 1-5, mapped to --chart-N; identity only, never chart marks. */
  colorSlot: z.number().int().min(1).max(5),
  createdAt: z.number(),
});

export const plannedEventSchema = z.object({
  label: z.string().min(1),
  kind: z.enum(["purchase", "new-card", "new-loan", "extra-payment", "expense-change", "income-change"]),
  startMonth: yearMonthSchema,
  /** Purchase/new-card/new-loan principal; extra-payment lump; monthly delta for the change kinds (may be negative). */
  amountCents: z.number().int(),
  /** purchase: the card the purchase lands on. */
  targetDebtId: z.string().nullable(),
  /** purchase / new-card: length of the 0% window in months; null = no promo. */
  promoMonths: z.number().int().min(1).nullable(),
  /** new-card: chosen monthly payment. */
  paymentCents: centsSchema.nullable(),
  /** new-loan: term and APR in basis points (e.g. 799 = 7.99%). */
  termMonths: z.number().int().min(1).nullable(),
  aprBps: z.number().int().min(0).nullable(),
  enabled: z.boolean(),
  tagIds: z.array(z.string()),
  createdAt: z.number(),
});

export const accountSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["checking", "savings", "investment", "property", "credit", "loan", "other"]),
  owner: z.string().min(1),
  /** Positive for assets; for credit/loan accounts the balance is what's owed. */
  balanceCents: z.number().int(),
  /** Plaid linkage (Phase B); null = manual account. */
  plaidItemId: z.string().nullable(),
  plaidAccountId: z.string().nullable(),
  active: z.boolean(),
  /** Day the balance was read; absent = assume yesterday. */
  balanceAsOf: isoDateSchema.nullable().optional(),
  createdAt: z.number(),
});

/** One net-worth snapshot per day, doc id = "YYYY-MM-DD". */
export const snapshotSchema = z.object({
  assetsCents: z.number().int(),
  liabilitiesCents: z.number().int(),
  createdAt: z.number(),
});

/**
 * One spending row in a monthly check-in. The verdict sorts the
 * row (needed / one-off / could cut); `reason` groups rows inside a verdict.
 */
export const checkinTxnSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().min(1),
  /** Positive = spent; negative = refund. */
  amountCents: z.number().int(),
  account: z.string().min(1),
  category: z.string().min(1),
  verdict: z.enum(["need", "oneoff", "cut"]),
  reason: z.string().min(1),
  pending: z.boolean(),
});

const labelledTextSchema = z.object({ title: z.string().min(1), detail: z.string() });

/**
 * Monthly check-in report, doc id = "YYYY-MM". Written whole by the import
 * flow; the spending math (totals, caps, pace) is derived in lib/checkin.ts.
 */
export const checkinSchema = z.object({
  month: yearMonthSchema,
  title: z.string().min(1),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  summary: z.string(),
  wins: z.array(z.string()),
  kpis: z.array(
    z.object({ label: z.string(), valueCents: z.number().int(), suffix: z.string(), hint: z.string() }),
  ),
  actions: z.array(z.object({ title: z.string(), body: z.string() })),
  transactions: z.array(checkinTxnSchema),
  /** "Needed up to a cap" groups: spend in `reason` above capCents counts as could-cut. */
  caps: z.array(z.object({ reason: z.string().min(1), capCents: centsSchema })),
  budget: z.array(
    z.object({
      category: z.string().min(1),
      label: z.string().min(1),
      planCents: centsSchema,
      realisticCents: centsSchema,
      note: z.string(),
    }),
  ),
  moneyIn: z.array(z.object({ label: z.string(), cents: centsSchema, oneTime: z.boolean() })),
  moneyOut: z.array(z.object({ label: z.string(), cents: centsSchema })),
  outlook: z.object({
    startCents: z.number().int(),
    monthName: z.string().min(1),
    events: z.array(
      z.object({ day: z.number().int().min(1).max(31), label: z.string(), cents: z.number().int() }),
    ),
  }),
  promos: z.array(
    z.object({
      when: z.string(),
      name: z.string(),
      cents: centsSchema,
      status: z.enum(["good", "warn", "crit"]),
      note: z.string(),
    }),
  ),
  changes: z.array(
    z.object({
      group: z.string().min(1),
      name: z.string().min(1),
      beforeCents: centsSchema.nullable(),
      afterCents: centsSchema,
      note: z.string(),
    }),
  ),
  insights: z.array(
    z.object({
      title: z.string(),
      verdict: z.string(),
      body: z.array(z.string()),
      steps: z.array(z.string()),
      quote: z.object({ text: z.string(), source: z.string() }).nullable(),
      options: z.array(z.object({ name: z.string(), value: z.string(), note: z.string() })),
    }),
  ),
  openQuestions: z.array(labelledTextSchema),
  answered: z.array(labelledTextSchema),
  /** Section callouts; `**bold**` is the only markup. */
  notes: z.object({
    spending: z.string(),
    sorted: z.string(),
    budget: z.string(),
    cashflow: z.string(),
    outlook: z.string(),
    changes: z.string(),
    method: z.string(),
  }),
  createdAt: z.number(),
});

/** Chart color slot (1-5 → --chart-N); customization stays inside the CVD-validated palette. */
export const colorSlotSchema = z.number().int().min(1).max(5);

export const householdSchema = z.object({
  name: z.string().min(1),
  memberUids: z.array(z.string()).min(1),
  currency: z.string().min(1),
  strategy: strategySchema,
  manualPriority: z.array(z.string()),
  extraMonthlyCents: centsSchema,
  /** OpenRouter model slug for Ask Glidepath; null = server default. */
  aiModel: z.string().max(120).nullable().optional(),
  /** Household goals/constraints the AI always sees (editable in Settings). */
  aiNotes: z.string().max(2000).nullable().optional(),
  /** Owner display name → chart slot; unlisted owners fall back to auto-assignment. */
  ownerColors: z.record(z.string(), colorSlotSchema).optional(),
  /** Expense category → chart slot; unlisted categories fall back to auto-assignment. */
  categoryColors: z.record(z.string(), colorSlotSchema).optional(),
  createdAt: z.number(),
});

export const userProfileSchema = z.object({
  displayName: z.string(),
  defaultHouseholdId: z.string().nullable(),
});

export type Lot = z.infer<typeof lotSchema>;
export type Debt = z.infer<typeof debtSchema> & { id: string };
export type Income = z.infer<typeof incomeSchema> & { id: string };
export type Expense = z.infer<typeof expenseSchema> & { id: string };
export type Tag = z.infer<typeof tagSchema> & { id: string };
export type PlannedEvent = z.infer<typeof plannedEventSchema> & { id: string };
export type Account = z.infer<typeof accountSchema> & { id: string };
export type Snapshot = z.infer<typeof snapshotSchema> & { id: string };
export type Household = z.infer<typeof householdSchema> & { id: string };
export type CheckinTxn = z.infer<typeof checkinTxnSchema>;
export type Checkin = z.infer<typeof checkinSchema> & { id: string };
export type UserProfile = z.infer<typeof userProfileSchema>;

/** Validates every document at the Firestore boundary; throws on bad data. */
export function converter<T extends { id: string }>(
  schema: z.ZodType<Omit<T, "id">>,
): FirestoreDataConverter<T> {
  return {
    toFirestore(value: T): DocumentData {
      const data: DocumentData = { ...value };
      delete data.id;
      return data;
    },
    fromFirestore(snapshot: QueryDocumentSnapshot): T {
      return { ...schema.parse(snapshot.data()), id: snapshot.id } as T;
    },
  };
}

export const debtConverter = converter<Debt>(debtSchema);
export const incomeConverter = converter<Income>(incomeSchema);
export const expenseConverter = converter<Expense>(expenseSchema);
export const tagConverter = converter<Tag>(tagSchema);
export const plannedEventConverter = converter<PlannedEvent>(plannedEventSchema);
export const accountConverter = converter<Account>(accountSchema);
export const snapshotConverter = converter<Snapshot>(snapshotSchema);
export const householdConverter = converter<Household>(householdSchema);
export const checkinConverter = converter<Checkin>(checkinSchema);
