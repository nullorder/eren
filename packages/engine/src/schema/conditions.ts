import { z } from "zod";
import {
  zCategory,
  zChannel,
  zIsoDate,
  zMccPattern,
  zNetwork,
  zNonNegPaise,
  zPaymentMode,
} from "./primitives.js";

const zStringSet = z
  .object({
    include: z.array(z.string().min(1)).nonempty().optional(),
    exclude: z.array(z.string().min(1)).nonempty().optional(),
  })
  .strict();

const zMccSet = z
  .object({
    include: z.array(zMccPattern).nonempty().optional(),
    exclude: z.array(zMccPattern).nonempty().optional(),
  })
  .strict();

const zCategorySet = z
  .object({
    include: z.array(zCategory).nonempty().optional(),
    exclude: z.array(zCategory).nonempty().optional(),
  })
  .strict();

/**
 * A predicate over a transaction. An omitted field is unconstrained; specified
 * fields are ANDed, `include` values are ORed, and `exclude` vetoes the match.
 */
export const zConditions = z
  .object({
    mcc: zMccSet.optional(),
    categories: zCategorySet.optional(),
    /** Canonical merchant or platform ids, e.g. "smartbuy", "amazon-in". */
    merchants: zStringSet.optional(),
    /** Cardholder attributes, e.g. "amazon-prime" or a relationship tier. */
    traits: zStringSet.optional(),
    channels: z.array(zChannel).nonempty().optional(),
    paymentModes: z.array(zPaymentMode).nonempty().optional(),
    networks: z.array(zNetwork).nonempty().optional(),
    /** Whether the transaction settles in rupees or a foreign currency. */
    settlement: z.enum(["domestic", "foreign"]).optional(),
    amountPaise: z
      .object({ min: zNonNegPaise.optional(), max: zNonNegPaise.optional() })
      .strict()
      .optional(),
    /** 0 = Sunday. For weekend and day-specific accelerators. */
    daysOfWeek: z.array(z.number().int().min(0).max(6)).nonempty().optional(),
    /** Limited-period offers that live inside an otherwise stable ruleset. */
    dateRange: z
      .object({ from: zIsoDate.optional(), to: zIsoDate.optional() })
      .strict()
      .optional(),
  })
  .strict();

export type Conditions = z.infer<typeof zConditions>;

/** Matches every transaction. */
export const ALWAYS: Conditions = {};
