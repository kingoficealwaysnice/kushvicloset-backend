import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { requireVendorAdmin } from "../utils"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await requireVendorAdmin(req)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: categories }, { data: shippingProfiles }] = await Promise.all([
    query.graph({
      entity: "product_category",
      fields: ["id", "name", "handle"],
    }),
    query.graph({
      entity: "shipping_profile",
      fields: ["id", "name", "type"],
    }),
  ])

  res.json({
    categories,
    shipping_profiles: shippingProfiles,
  })
}
