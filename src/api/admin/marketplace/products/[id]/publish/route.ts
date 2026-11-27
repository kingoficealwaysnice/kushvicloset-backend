import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { canPublishProduct } from "../../../../../../security/marketplace-policy"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const productId = req.params.id
  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    fields: ["id", "metadata", "vendor.id", "vendor.status"],
    filters: { id: productId },
  })

  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product was not found")
  }
  if (!canPublishProduct(product.vendor?.status)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Approve the boutique before publishing its product"
    )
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
            vendor_id: product.vendor.id,
          },
        },
      ],
    },
  })

  res.json({ product: result[0] })
}
