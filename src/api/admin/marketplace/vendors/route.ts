import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: vendors } = await query.graph({
    entity: "vendor",
    fields: [
      "id",
      "name",
      "handle",
      "status",
      "city",
      "phone",
      "gst_number",
      "document_url",
      "created_at",
      "admins.email",
      "admins.first_name",
      "admins.last_name",
      "products.id",
    ],
  })
  res.json({ vendors })
}
