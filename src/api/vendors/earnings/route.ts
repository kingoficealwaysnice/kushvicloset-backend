import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { COMMISSION_MODULE } from "../../../modules/commission"
import CommissionModuleService from "../../../modules/commission/service"
import { SELLER_LEDGER_MODULE } from "../../../modules/seller-ledger"
import SellerLedgerModuleService from "../../../modules/seller-ledger/service"
import { SETTLEMENT_MODULE } from "../../../modules/settlement"
import SettlementModuleService from "../../../modules/settlement/service"
import { MarketplaceSecurityError, scopedVendorId } from "../../../security/marketplace-policy"
import { requireVendorAdmin } from "../utils"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const admin = await requireVendorAdmin(req)
  let vendorId = admin.vendor.id
  try {
    vendorId = scopedVendorId(admin.vendor.id, req.query.vendor_id)
  } catch (error) {
    if (error instanceof MarketplaceSecurityError) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message)
    }
    throw error
  }
  const commissionService: CommissionModuleService = req.scope.resolve(COMMISSION_MODULE)
  const ledgerService: SellerLedgerModuleService = req.scope.resolve(SELLER_LEDGER_MODULE)
  const settlementService: SettlementModuleService = req.scope.resolve(SETTLEMENT_MODULE)

  const listConfig = { take: 200 }
  const [commissions, ledger, settlements, balance] = await Promise.all([
    commissionService.listCommissionEntries({ vendor_id: vendorId }, listConfig),
    ledgerService.listLedgerEntries({ vendor_id: vendorId }, listConfig),
    settlementService.listSettlements({ vendor_id: vendorId }, listConfig),
    ledgerService.balanceFor(vendorId),
  ])

  res.json({
    vendor_id: vendorId,
    balance,
    commissions,
    ledger,
    settlements,
  })
}
