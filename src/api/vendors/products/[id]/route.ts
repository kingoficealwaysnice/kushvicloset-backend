import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { requireVendorAdmin } from "../../utils"
import { presentVendorProduct, VENDOR_PRODUCT_FIELDS } from "../view"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const admin = await requireVendorAdmin(req)
  const productId = req.params.id
  const owned = (admin.vendor.products || []).some(
    (product: { id?: string }) => product?.id === productId
  )
  if (!owned) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product was not found")
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: VENDOR_PRODUCT_FIELDS,
    filters: { id: productId },
  })
  const product = data[0]
  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product was not found")
  }

  res.json({ product: presentVendorProduct(product) })
}
