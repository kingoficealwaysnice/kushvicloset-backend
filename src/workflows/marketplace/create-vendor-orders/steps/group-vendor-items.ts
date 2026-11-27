import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { CartLineItemDTO } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, promiseAll } from "@medusajs/framework/utils"
import { groupCartItemsByVendor } from "../../../../security/marketplace-policy"

export type GroupVendorItemsStepInput = {
  cart: {
    items?: CartLineItemDTO[]
  }
}

const groupVendorItemsStep = createStep(
  "group-vendor-items",
  async ({ cart }: GroupVendorItemsStepInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const vendorByProductId: Record<string, string | undefined> = {}

    await promiseAll(
      (cart.items || []).map(async (item) => {
        if (!item.product_id) {
          return
        }
        const {
          data: [product],
        } = await query.graph({
          entity: "product",
          fields: ["vendor.id"],
          filters: { id: item.product_id },
        })
        vendorByProductId[item.product_id] = product?.vendor?.id
      })
    )

    return new StepResponse({
      vendorsItems: groupCartItemsByVendor(cart.items, vendorByProductId),
    })
  }
)

export default groupVendorItemsStep
