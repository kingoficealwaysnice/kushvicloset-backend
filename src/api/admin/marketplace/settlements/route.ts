import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import createSettlementWorkflow from "../../../../workflows/marketplace/create-settlement"

const SettlementSchema = z
  .object({
    vendor_id: z.string().min(1),
    amount: z.number().int().positive(),
    currency_code: z.string().min(3).max(3).default("inr"),
    idempotency_key: z.string().trim().min(8).max(120),
    note: z.string().max(240).optional(),
  })
  .strict()

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const parsed = SettlementSchema.safeParse(req.body)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Settlement request is invalid")
  }
  const { result } = await createSettlementWorkflow(req.scope).run({
    input: {
      vendorId: parsed.data.vendor_id,
      amount: parsed.data.amount,
      currencyCode: parsed.data.currency_code,
      idempotencyKey: parsed.data.idempotency_key,
      note: parsed.data.note,
    },
  })
  res.status(201).json(result)
}
