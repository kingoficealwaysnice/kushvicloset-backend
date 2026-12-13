import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MARKETPLACE_MODULE } from "../../../../../../modules/marketplace"
import MarketplaceModuleService from "../../../../../../modules/marketplace/service"
import { sendVendorStatusEmail } from "../../../../../../lib/transactional-email"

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
  let emailNotifications: Array<string> = []
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "vendor",
      fields: ["id", "name", "admins.email"],
      filters: { id: vendorId },
    })
    const recipientVendor = data?.[0]
    emailNotifications = await Promise.all(
      (recipientVendor?.admins || [])
        .map((admin) => admin?.email?.trim())
        .filter((email): email is string => Boolean(email))
        .map((email: string) =>
          sendVendorStatusEmail(req.scope, {
            email,
            name: recipientVendor?.name || "Seller",
            vendorId,
            status,
          })
        )
    )
  } catch (error) {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(
      `Could not send vendor status email for ${vendorId}: ${
        error instanceof Error ? error.message : "unknown error"
      }`
    )
  }
  res.json({ vendor: updated, email_notifications: emailNotifications })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  await setStatus(req, res, "approved")
}
