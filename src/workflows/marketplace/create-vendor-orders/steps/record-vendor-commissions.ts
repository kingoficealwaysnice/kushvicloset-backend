import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { CartLineItemDTO } from "@medusajs/framework/types"
import { COMMISSION_MODULE } from "../../../../modules/commission"
import CommissionModuleService from "../../../../modules/commission/service"
import { toMoney } from "../../../../modules/commission/calculate"
import { SELLER_LEDGER_MODULE } from "../../../../modules/seller-ledger"
import SellerLedgerModuleService from "../../../../modules/seller-ledger/service"
import { commissionIdempotencyKey, ledgerLinesForSale } from "../../../../security/marketplace-policy"

type VendorOrderRef = {
  id: string
  vendor?: { id: string }
}

type StepInput = {
  parentOrderId: string
  currencyCode: string
  vendorsItems: Record<string, CartLineItemDTO[]>
  vendorOrders: VendorOrderRef[]
}

function grossFor(items: CartLineItemDTO[] = []) {
  return items.reduce((sum, item) => {
    return sum + toMoney(item.unit_price) * toMoney(item.quantity || 1)
  }, 0)
}

const recordVendorCommissionsStep = createStep(
  "record-vendor-commissions",
  async (
    { parentOrderId, currencyCode, vendorsItems, vendorOrders }: StepInput,
    { container }
  ) => {
    const commissionService: CommissionModuleService =
      container.resolve(COMMISSION_MODULE)
    const ledgerService: SellerLedgerModuleService =
      container.resolve(SELLER_LEDGER_MODULE)
    const recorded: string[] = []

    for (const [vendorId, items] of Object.entries(vendorsItems)) {
      const vendorOrder =
        vendorOrders.find((order) => order.vendor?.id === vendorId) ||
        vendorOrders.find((order) => order.id === parentOrderId)
      const vendorOrderId = vendorOrder?.id || parentOrderId
      const idempotencyKey = commissionIdempotencyKey(parentOrderId, vendorId)
      const { entry, created } = await commissionService.recordSale({
        parentOrderId,
        vendorOrderId,
        vendorId,
        currencyCode,
        grossAmount: grossFor(items),
        idempotencyKey,
      })
      const lines = ledgerLinesForSale({
        created,
        vendorId,
        currencyCode,
        idempotencyKey,
        entry,
      })
      if (lines.length) {
        await ledgerService.createLedgerEntries(lines)
        recorded.push(entry.id)
      }
    }

    return new StepResponse({ recorded })
  }
)

export default recordVendorCommissionsStep
