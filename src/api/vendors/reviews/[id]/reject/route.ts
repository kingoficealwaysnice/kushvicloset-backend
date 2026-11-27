import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../../../../modules/product-review"
import ProductReviewModuleService from "../../../../../modules/product-review/service"
import { requireVendorAdmin } from "../../../utils"

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const admin = await requireVendorAdmin(req)
  const reviews: ProductReviewModuleService = req.scope.resolve(PRODUCT_REVIEW_MODULE)
  const [review] = await reviews.listReviews({ id: req.params.id }, { take: 1 })
  if (!review || review.vendor_id !== admin.vendor.id) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Review was not found")
  }

  if (review.status === "rejected") {
    res.json({ review: { id: review.id, status: review.status } })
    return
  }

  const updated = await reviews.updateReviews({ id: review.id, status: "rejected" })
  const saved = Array.isArray(updated) ? updated[0] : updated
  res.json({ review: { id: saved.id, status: saved.status } })
}
