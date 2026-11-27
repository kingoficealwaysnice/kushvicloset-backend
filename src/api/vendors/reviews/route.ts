import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../../modules/product-review"
import ProductReviewModuleService from "../../../modules/product-review/service"
import { MarketplaceSecurityError, scopedVendorId } from "../../../security/marketplace-policy"
import { reviewImages, storedPolls } from "../../../modules/product-review/polls"
import { requireVendorAdmin } from "../utils"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const admin = await requireVendorAdmin(req)
  try {
    scopedVendorId(admin.vendor.id, req.query.vendor_id)
  } catch (error) {
    if (error instanceof MarketplaceSecurityError) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message)
    }
    throw error
  }

  const reviews: ProductReviewModuleService = req.scope.resolve(PRODUCT_REVIEW_MODULE)
  const rows = await reviews.listReviews(
    { vendor_id: admin.vendor.id },
    { take: 200, order: { created_at: "DESC" } }
  )

  res.json({
    reviews: rows.map((review) => ({
      id: review.id,
      product_id: review.product_id,
      product_title: review.product_title,
      rating: review.rating,
      content: review.content,
      title: review.title,
      first_name: review.first_name,
      last_name: review.last_name,
      status: review.status,
      images: reviewImages(review.images),
      polls: storedPolls(review.polls),
      created_at: review.created_at,
    })),
  })
}
