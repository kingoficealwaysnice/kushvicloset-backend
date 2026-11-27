import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MARKETPLACE_MODULE } from "../../../../../../modules/marketplace"
import MarketplaceModuleService from "../../../../../../modules/marketplace/service"

async function setStatus(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  status: "approved" | "rejected" | "suspended"
) {
  const marketplace: MarketplaceModuleService = req.scope.resolve(MARKETPLACE_MODULE)
  const vendorId = req.params.id
  const [vendor] = await marketplace.listVendors({ id: vendorId })
  if (!vendor) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Vendor was not found")
  }
  const updated = await marketplace.updateVendors({ id: vendorId, status })
  res.json({ vendor: updated })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  await setStatus(req, res, "approved")
}
