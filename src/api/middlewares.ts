import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { AdminCreateProduct } from "@medusajs/medusa/api/admin/products/validators"
import { API_ACCESS } from "../security/marketplace-policy"
import { PostVendorCategorySchema } from "./vendors/categories/route"
import { PostVendorCreateSchema } from "./vendors/route"
import { PostStoreReviewSchema } from "./store/reviews/route"

const bodyValidators = {
  "vendor-register": [validateAndTransformBody(PostVendorCreateSchema)],
  "vendor-products-write": [validateAndTransformBody(AdminCreateProduct)],
  "vendor-category-write": [validateAndTransformBody(PostVendorCategorySchema)],
}

export default defineMiddlewares({
  routes: [
    ...API_ACCESS.filter((rule) => rule.actor === "vendor" || rule.actor === "user").map((rule) => ({
      matcher: rule.matcher,
      method: rule.methods,
      middlewares: [
        rule.allowUnregistered
          ? authenticate(rule.actor, ["session", "bearer"], { allowUnregistered: true })
          : authenticate(rule.actor, rule.actor === "user" ? ["session", "bearer", "api-key"] : ["session", "bearer"]),
        ...(bodyValidators[rule.id as keyof typeof bodyValidators] || []),
      ],
    })),
    {
      method: ["POST"],
      matcher: "/store/reviews",
      middlewares: [
        authenticate("customer", ["session", "bearer"]),
        validateAndTransformBody(PostStoreReviewSchema),
      ],
    },
    {
      method: ["GET"],
      matcher: "/store/products/:id/reviews",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
  ],
})
