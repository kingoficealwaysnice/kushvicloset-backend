import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MARKETPLACE_MODULE } from "../../../modules/marketplace"
import MarketplaceModuleService from "../../../modules/marketplace/service"
import { toPublicVendor } from "../../../security/marketplace-policy"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const marketplace: MarketplaceModuleService = req.scope.resolve(MARKETPLACE_MODULE)
  const handle = typeof req.query.handle === "string" ? req.query.handle : undefined
  const vendors = await marketplace.listVendors({
    status: "approved",
    ...(handle ? { handle } : {}),
  })
  res.json({ vendors: vendors.map(toPublicVendor) })
}
