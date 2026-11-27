import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { COMMISSION_MODULE } from "../../../../modules/commission"
import CommissionModuleService from "../../../../modules/commission/service"

const RuleSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    rate_bps: z.number().int().min(0).max(10000),
    vendor_id: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .strict()

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const commission: CommissionModuleService = req.scope.resolve(COMMISSION_MODULE)
  const rules = await commission.listCommissionRules({})
  const entries = await commission.listCommissionEntries({})
  res.json({ rules, entries })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const parsed = RuleSchema.safeParse(req.body)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Commission rule is invalid")
  }
  const commission: CommissionModuleService = req.scope.resolve(COMMISSION_MODULE)
  const rule = await commission.createCommissionRules({
    name: parsed.data.name,
    rate_bps: parsed.data.rate_bps,
    vendor_id: parsed.data.vendor_id || null,
    is_active: parsed.data.is_active ?? true,
  })
  res.status(201).json({ rule })
}
