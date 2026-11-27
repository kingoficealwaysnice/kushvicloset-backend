import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

export async function requireVendorAdmin(req: AuthenticatedMedusaRequest) {
  const actorId = req.auth_context?.actor_id
  if (!actorId) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Vendor login is required")
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "vendor_admin",
    fields: [
      "id",
      "email",
      "first_name",
      "last_name",
      "vendor.id",
      "vendor.handle",
      "vendor.name",
      "vendor.logo",
      "vendor.description",
      "vendor.status",
      "vendor.gst_number",
      "vendor.phone",
      "vendor.city",
      "vendor.document_url",
      "vendor.payout_destination",
      "vendor.products.id",
      "vendor.orders.id",
    ],
    filters: { id: actorId },
  })

  const admin = data[0]
  if (!admin?.vendor?.id) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Vendor account was not found")
  }
  return admin
}
