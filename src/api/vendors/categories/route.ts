import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { createProductCategoriesWorkflow } from "@medusajs/medusa/core-flows"
import {
  canCreateProduct,
  MarketplaceSecurityError,
  vendorCategoryCreatePayload,
} from "../../../security/marketplace-policy"
import { requireVendorAdmin } from "../utils"

export const PostVendorCategorySchema = z.strictObject({
  name: z.string().trim().min(2).max(80),
  handle: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  description: z.string().trim().max(500).optional(),
  parent_category_id: z.string().trim().min(1).optional(),
})

type RequestBody = z.infer<typeof PostVendorCategorySchema>

export const POST = async (
  req: AuthenticatedMedusaRequest<RequestBody>,
  res: MedusaResponse
) => {
  const admin = await requireVendorAdmin(req)
  if (!canCreateProduct(admin.vendor.status)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Only approved boutiques can create categories"
    )
  }

  let category
  try {
    category = vendorCategoryCreatePayload(req.validatedBody)
  } catch (error) {
    if (error instanceof MarketplaceSecurityError) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message)
    }
    throw error
  }

  const { result } = await createProductCategoriesWorkflow(req.scope).run({
    input: {
      product_categories: [
        {
          name: category.name,
          handle: category.handle,
          description: category.description,
          is_active: category.is_active,
          is_internal: category.is_internal,
          ...(category.parent_category_id ? { parent_category_id: category.parent_category_id } : {}),
        },
      ],
    },
  })

  res.status(201).json({ category: result[0] })
}
