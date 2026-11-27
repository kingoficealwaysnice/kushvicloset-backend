import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { MARKETPLACE_MODULE } from "../../../modules/marketplace"
import MarketplaceModuleService from "../../../modules/marketplace/service"
import { requireVendorAdmin } from "../utils"
import { sanitizeVendorUpdate } from "../../../security/marketplace-policy"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const admin = await requireVendorAdmin(req)
  res.json({ vendor: admin.vendor, admin: publicAdmin(admin) })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const parsed = sanitizeVendorUpdate(req.body)
  if (!parsed.ok) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.message)
  }
  const admin = await requireVendorAdmin(req)
  const marketplace: MarketplaceModuleService = req.scope.resolve(MARKETPLACE_MODULE)
  const vendor = await marketplace.updateVendors({
    id: admin.vendor.id,
    ...parsed.data,
  })
  res.json({ vendor })
}

function publicAdmin(admin: {
  id: string
  email: string
  first_name?: string | null
  last_name?: string | null
}) {
  return {
    id: admin.id,
    email: admin.email,
    first_name: admin.first_name,
    last_name: admin.last_name,
  }
}
