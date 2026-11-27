import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { createReviewWorkflow } from "../../../workflows/create-review"
import { normalizePollAnswers } from "../../../modules/product-review/polls"

const cloudinaryImage = z.string().trim().refine((value) => {
  try {
    const url = new URL(value)
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com"
  } catch {
    return false
  }
}, "Review photos must be uploaded images.")

export const PostStoreReviewSchema = z
  .object({
    title: z.string().trim().max(120).optional(),
    content: z.string().trim().min(3).max(2000),
    rating: z.number().int().min(1).max(5),
    product_id: z.string().trim().min(1),
    images: z.array(cloudinaryImage).max(3).optional(),
    polls: z.record(z.string().trim().min(1).max(40), z.number().int().min(1).max(5)),
  })
  .strict()

type PostStoreReviewReq = z.infer<typeof PostStoreReviewSchema>

export const POST = async (req: AuthenticatedMedusaRequest<PostStoreReviewReq>, res: MedusaResponse) => {
  const customerId = req.auth_context?.actor_id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "customer",
    fields: ["id", "first_name", "last_name"],
    filters: { id: customerId },
  })
  const customer = data[0]
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "categories.handle"],
    filters: { id: req.validatedBody.product_id },
  })
  const normalized = normalizePollAnswers(products?.[0]?.categories?.[0]?.handle, req.validatedBody.polls)
  if ("error" in normalized) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, normalized.error || "Rate each poll from 1 to 5 stars.")
  }
  const { result } = await createReviewWorkflow(req.scope).run({
    input: {
      title: req.validatedBody.title,
      content: req.validatedBody.content,
      rating: req.validatedBody.rating,
      product_id: req.validatedBody.product_id,
      images: req.validatedBody.images || [],
      polls: normalized.polls,
      customer_id: customerId,
      first_name: customer?.first_name || "Customer",
      last_name: customer?.last_name || "",
    },
  })

  res.status(201).json(result)
}
