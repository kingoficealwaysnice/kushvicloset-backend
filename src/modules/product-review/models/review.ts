import { model } from "@medusajs/framework/utils"

const Review = model
  .define("review", {
    id: model.id().primaryKey(),
    title: model.text().nullable(),
    content: model.text(),
    rating: model.number(),
    first_name: model.text(),
    last_name: model.text(),
    status: model.enum(["pending", "approved", "rejected"]).default("approved"),
    product_id: model.text().index("IDX_REVIEW_PRODUCT_ID"),
    product_title: model.text(),
    customer_id: model.text().nullable(),
    vendor_id: model.text().index("IDX_REVIEW_VENDOR_ID"),
    images: model.json().nullable(),
    polls: model.json().nullable(),
  })
  .checks([
    {
      name: "rating_range",
      expression: (columns) => `${columns.rating} >= 1 AND ${columns.rating} <= 5`,
    },
  ])

export default Review
