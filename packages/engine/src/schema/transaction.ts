import { z } from "zod";
import {
  zCategory,
  zChannel,
  zIsoDate,
  zNetwork,
  zNonNegPaise,
  zPaymentMode,
} from "./primitives.js";

/**
 * The transaction as it arrives from outside the engine.
 *
 * Validating here is what lets a natural-language layer extract intent without
 * being able to invent a number: a bad parse produces a transaction that either
 * fails this schema or evaluates to a visibly wrong answer.
 */
export const zTransaction = z
  .object({
    amountPaise: zNonNegPaise,
    date: zIsoDate,
    channel: zChannel,
    paymentMode: zPaymentMode,
    mcc: z
      .string()
      .regex(/^\d{4}$/, "an MCC is exactly four digits")
      .optional(),
    merchantId: z.string().min(1).optional(),
    merchantName: z.string().min(1).optional(),
    category: zCategory.optional(),
    settlement: z.enum(["domestic", "foreign"]).optional(),
  })
  .strict();

export type TransactionInput = z.infer<typeof zTransaction>;

export const zCardInstance = z
  .object({
    cardId: z.string().min(1),
    network: zNetwork.optional(),
    statementDay: z.number().int().min(1).max(31).optional(),
    openedOn: zIsoDate.optional(),
    traits: z.array(z.string().min(1)).optional(),
  })
  .strict();

/** MCC to category lookup, as published alongside the card rules. */
export const zMccCategories = z.record(
  z.string().regex(/^\d{4}$/, "an MCC is exactly four digits"),
  zCategory,
);

export function toMccMap(record: Record<string, string>): Map<string, z.infer<typeof zCategory>> {
  const parsed = zMccCategories.parse(record);
  return new Map(Object.entries(parsed));
}
