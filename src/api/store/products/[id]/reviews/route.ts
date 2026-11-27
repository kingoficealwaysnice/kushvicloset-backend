import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../../../../modules/product-review"
import ProductReviewModuleService from "../../../../../modules/product-review/service"
import { pollsForHandle, reviewImages, storedPolls } from "../../../../../modules/product-review/polls"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const productId = req.params.id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "categories.handle"],
    filters: { id: productId },
  })
  const polls = pollsForHandle(products?.[0]?.categories?.[0]?.handle)
  const reviews: ProductReviewModuleService = req.scope.resolve(PRODUCT_REVIEW_MODULE)
  const rows = await reviews.listReviews(
    { product_id: productId, status: "approved" },
    { take: 100, order: { created_at: "DESC" } }
  )
  const customerId = req.auth_context?.actor_id
  const [existing] = customerId
    ? await reviews.listReviews({ product_id: productId, customer_id: customerId }, { take: 1 })
    : []
  const alreadyReviewed = Boolean(existing)

  res.json({
    reviews: rows.map((review) => ({
      id: review.id,
      product_id: review.product_id,
      rating: review.rating,
      content: review.content,
      title: review.title,
      first_name: review.first_name,
      last_name: review.last_name,
      images: reviewImages(review.images),
      polls: storedPolls(review.polls),
      created_at: review.created_at,
    })),
    count: rows.length,
    average_rating: await reviews.getAverageRating(productId),
    can_review: Boolean(customerId) && !alreadyReviewed,
    polls,
  })
}
