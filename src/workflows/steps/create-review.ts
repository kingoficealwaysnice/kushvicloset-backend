import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../modules/product-review"
import ProductReviewModuleService from "../../modules/product-review/service"

export type CreateReviewStepInput = {
  title?: string | null
  content: string
  rating: number
  product_id: string
  product_title: string
  customer_id?: string | null
  vendor_id: string
  first_name: string
  last_name: string
  images?: string[]
  polls?: Array<{ key: string; label: string; score: number }>
}

export const createReviewStep = createStep(
  "create-review",
  async (input: CreateReviewStepInput, { container }) => {
    if (!input.vendor_id) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "This product is not assigned to a boutique")
    }

    const reviews: ProductReviewModuleService = container.resolve(PRODUCT_REVIEW_MODULE)
    if (input.customer_id) {
      const [existing] = await reviews.listReviews({
        product_id: input.product_id,
        customer_id: input.customer_id,
      })
      if (existing) {
        throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, "You have already reviewed this product")
      }
    }

    const review = await reviews.createReviews({
      title: input.title || null,
      content: input.content,
      rating: input.rating,
      product_id: input.product_id,
      product_title: input.product_title,
      customer_id: input.customer_id || null,
      vendor_id: input.vendor_id,
      first_name: input.first_name,
      last_name: input.last_name,
      images: { items: input.images || [] },
      polls: { items: input.polls || [] },
      status: "approved",
    })

    return new StepResponse(review, review.id)
  },
  async (reviewId, { container }) => {
    if (!reviewId) return
    const reviews: ProductReviewModuleService = container.resolve(PRODUCT_REVIEW_MODULE)
    await reviews.deleteReviews(reviewId)
  }
)
