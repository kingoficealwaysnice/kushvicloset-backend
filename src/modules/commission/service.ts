import { MedusaService } from "@medusajs/framework/utils"
import { calculateCommission } from "./calculate"
import CommissionEntry from "./models/commission-entry"
import CommissionRule from "./models/commission-rule"

export const DEFAULT_COMMISSION_RATE_BPS = 1500

type RecordSaleInput = {
  parentOrderId: string
  vendorOrderId: string
  vendorId: string
  currencyCode: string
  grossAmount: number
  idempotencyKey: string
}

class CommissionModuleService extends MedusaService({
  CommissionRule,
  CommissionEntry,
}) {
  async resolveRateBps(vendorId: string) {
    const rules = await this.listCommissionRules({ is_active: true })
    const vendorRule = rules.find((rule) => rule.vendor_id === vendorId)
    const platformRule = rules.find((rule) => !rule.vendor_id)
    return vendorRule?.rate_bps ?? platformRule?.rate_bps ?? DEFAULT_COMMISSION_RATE_BPS
  }

  async recordSale(input: RecordSaleInput) {
    const [existing] = await this.listCommissionEntries({
      idempotency_key: input.idempotencyKey,
    })
    if (existing) {
      return { entry: existing, created: false }
    }

    const rateBps = await this.resolveRateBps(input.vendorId)
    const amounts = calculateCommission(input.grossAmount, rateBps)
    const entry = await this.createCommissionEntries({
      parent_order_id: input.parentOrderId,
      vendor_order_id: input.vendorOrderId,
      vendor_id: input.vendorId,
      currency_code: input.currencyCode,
      gross_amount: amounts.grossAmount,
      commission_amount: amounts.commissionAmount,
      net_amount: amounts.netAmount,
      rate_bps: amounts.rateBps,
      status: "pending",
      idempotency_key: input.idempotencyKey,
    })

    return { entry, created: true }
  }
}

export default CommissionModuleService
