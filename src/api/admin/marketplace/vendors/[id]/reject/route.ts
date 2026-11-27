import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MARKETPLACE_MODULE } from "../../../../../../modules/marketplace"
import MarketplaceModuleService from "../../../../../../modules/marketplace/service"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const marketplace: MarketplaceModuleService = req.scope.resolve(MARKETPLACE_MODULE)
  const vendorId = req.params.id
  const [vendor] = await marketplace.listVendors({ id: vendorId })
  if (!vendor) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Vendor was not found")
  }
  const updated = await marketplace.updateVendors({ id: vendorId, status: "rejected" })
  res.json({ vendor: updated })
}
