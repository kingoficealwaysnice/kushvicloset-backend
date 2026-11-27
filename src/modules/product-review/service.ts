import { MedusaService } from "@medusajs/framework/utils"
import Review from "./models/review"

class ProductReviewModuleService extends MedusaService({
  Review,
}) {
  async getAverageRating(productId: string) {
    const reviews = await this.listReviews(
      { product_id: productId, status: "approved" },
      { take: 500 }
    )
    if (!reviews.length) return 0
    const total = reviews.reduce((sum, review) => sum + Number(review.rating), 0)
    return Math.round((total / reviews.length) * 10) / 10
  }
}

export default ProductReviewModuleService
