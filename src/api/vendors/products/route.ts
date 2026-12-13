import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import createVendorProductWorkflow from "../../../workflows/marketplace/create-vendor-product"
import { requireVendorAdmin } from "../utils"
import { filterOwned, MarketplaceSecurityError, scopedVendorId } from "../../../security/marketplace-policy"
import { presentVendorProduct, VENDOR_PRODUCT_FIELDS } from "./view"

function scopeVendor(actorVendorId: string, requested: unknown) {
  try {
    return scopedVendorId(actorVendorId, requested)
  } catch (error) {
    if (error instanceof MarketplaceSecurityError) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message)
    }
    throw error
  }
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const admin = await requireVendorAdmin(req)
  scopeVendor(admin.vendor.id, req.query.vendor_id)
  const productIds = (admin.vendor.products || []).flatMap((product) =>
    product?.id ? [product.id] : []
  )

  if (!productIds.length) {
    res.json({ products: [] })
    return
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product",
    fields: VENDOR_PRODUCT_FIELDS,
    filters: { id: productIds },
  })

  const existingProducts = products.flatMap((product) => product ? [product] : [])
  res.json({
    products: filterOwned(existingProducts, productIds).map((product) => presentVendorProduct(product)),
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminCreateProduct>,
  res: MedusaResponse
) => {
  const { result } = await createVendorProductWorkflow(req.scope).run({
    input: {
      vendor_admin_id: req.auth_context.actor_id,
      product: req.validatedBody,
    },
  })

  res.status(201).json({ product: result.product })
}
