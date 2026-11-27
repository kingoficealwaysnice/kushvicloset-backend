import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { canPublishProduct } from "../../../../../security/marketplace-policy"
import { requireVendorAdmin } from "../../../utils"

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const admin = await requireVendorAdmin(req)
  const productId = req.params.id
  const owned = (admin.vendor.products || []).some(
    (product: { id?: string }) => product?.id === productId
  )
  if (!owned) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product was not found")
  }
  if (!canPublishProduct(admin.vendor.status)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Approve the boutique before publishing its product"
    )
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: productId },
  })
  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product was not found")
  }

  const { result } = await updateProductsWorkflow(req.scope).run({
    input: {
      products: [
        {
          id: productId,
          status: "published",
          metadata: {
            ...(product.metadata || {}),
            approval_status: "approved",
            vendor_id: admin.vendor.id,
            vendor_name: admin.vendor.name,
            vendor_handle: admin.vendor.handle,
          },
        },
      ],
    },
  })

  res.json({ product: result[0] })
}
