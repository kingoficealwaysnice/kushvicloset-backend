import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"
import { createReviewStep } from "./steps/create-review"

type CreateReviewInput = {
  title?: string
  content: string
  rating: number
  product_id: string
  customer_id?: string
  first_name: string
  last_name: string
  images?: string[]
  polls?: Array<{ key: string; label: string; score: number }>
}

export const createReviewWorkflow = createWorkflow("create-review", (input: CreateReviewInput) => {
  const { data: products } = useQueryGraphStep({
    entity: "product",
    fields: ["id", "title", "vendor.id", "categories.handle"],
    filters: { id: input.product_id },
    options: { throwIfKeyNotFound: true },
  }).config({ name: "fetch-review-product" })

  const reviewInput = transform({ products, input }, (data) => {
    const product = data.products[0]
    return {
      title: data.input.title,
      content: data.input.content,
      rating: data.input.rating,
      product_id: data.input.product_id,
      product_title: product?.title || "Product",
      customer_id: data.input.customer_id,
      vendor_id: product?.vendor?.id || "",
      first_name: data.input.first_name,
      last_name: data.input.last_name,
      images: data.input.images || [],
      polls: data.input.polls || [],
    }
  })

  const review = createReviewStep(reviewInput)
  return new WorkflowResponse({ review })
})
