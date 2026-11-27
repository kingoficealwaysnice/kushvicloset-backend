import {
  createStep,
  StepResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  CartLineItemDTO,
  LinkDefinition,
  OrderDTO,
} from "@medusajs/framework/types"
import { Modules, promiseAll } from "@medusajs/framework/utils"
import {
  cancelOrderWorkflow,
  createOrderWorkflow,
} from "@medusajs/medusa/core-flows"
import { MARKETPLACE_MODULE } from "../../../../modules/marketplace"
import MarketplaceModuleService from "../../../../modules/marketplace/service"

type StepInput = {
  parentOrder: OrderDTO
  vendorsItems: Record<string, CartLineItemDTO[]>
}

function prepareOrderData(items: CartLineItemDTO[], parentOrder: OrderDTO) {
  return {
    items,
    metadata: {
      parent_order_id: parentOrder.id,
    },
    region_id: parentOrder.region_id,
    customer_id: parentOrder.customer_id,
    sales_channel_id: parentOrder.sales_channel_id,
    email: parentOrder.email,
    currency_code: parentOrder.currency_code,
    shipping_address_id: parentOrder.shipping_address?.id,
    billing_address_id: parentOrder.billing_address?.id,
    shipping_methods: parentOrder.shipping_methods?.map((shippingMethod) => ({
      name: shippingMethod.name,
      amount: shippingMethod.amount,
      shipping_option_id: shippingMethod.shipping_option_id,
      data: shippingMethod.data,
      tax_lines: shippingMethod.tax_lines?.map((taxLine) => ({
        code: taxLine.code,
        rate: taxLine.rate,
        provider_id: taxLine.provider_id,
        tax_rate_id: taxLine.tax_rate_id,
        description: taxLine.description,
      })),
      adjustments: shippingMethod.adjustments?.map((adjustment) => ({
        code: adjustment.code,
        amount: adjustment.amount,
        description: adjustment.description,
        promotion_id: adjustment.promotion_id,
        provider_id: adjustment.provider_id,
      })),
    })),
  }
}

const createVendorOrdersStep = createStep(
  "create-vendor-orders",
  async ({ vendorsItems, parentOrder }: StepInput, { container, context }) => {
    const linkDefs: LinkDefinition[] = []
    const createdOrders: Array<OrderDTO & { vendor?: { id: string } }> = []
    const vendorIds = Object.keys(vendorsItems)
    const marketplaceModuleService: MarketplaceModuleService =
      container.resolve(MARKETPLACE_MODULE)

    if (!vendorIds.length) {
      return new StepResponse(
        { orders: createdOrders, linkDefs },
        { created_orders: [] as OrderDTO[] }
      )
    }

    const vendors = await marketplaceModuleService.listVendors({
      id: vendorIds,
    })

    if (vendorIds.length === 1) {
      linkDefs.push({
        [MARKETPLACE_MODULE]: { vendor_id: vendors[0].id },
        [Modules.ORDER]: { order_id: parentOrder.id },
      })
      return new StepResponse(
        {
          orders: [{ ...parentOrder, vendor: vendors[0] }],
          linkDefs,
        },
        { created_orders: [] as OrderDTO[] }
      )
    }

    try {
      await promiseAll(
        vendorIds.map(async (vendorId) => {
          const items = vendorsItems[vendorId]
          const vendor = vendors.find((entry) => entry.id === vendorId)
          if (!vendor) {
            return
          }
          const { result: childOrder } = await createOrderWorkflow(container).run({
            input: prepareOrderData(items, parentOrder),
            context,
          })
          createdOrders.push({ ...childOrder, vendor })
          linkDefs.push({
            [MARKETPLACE_MODULE]: { vendor_id: vendor.id },
            [Modules.ORDER]: { order_id: childOrder.id },
          })
        })
      )
    } catch (error) {
      return StepResponse.permanentFailure(
        `An error occurred while creating vendor orders: ${error}`,
        { created_orders: createdOrders }
      )
    }

    return new StepResponse(
      { orders: createdOrders, linkDefs },
      { created_orders: createdOrders }
    )
  },
  async (data, { container, context }) => {
    if (!data?.created_orders?.length) {
      return
    }
    await promiseAll(
      data.created_orders.map((createdOrder) => {
        return cancelOrderWorkflow(container).run({
          input: { order_id: createdOrder.id },
          context,
          container,
        })
      })
    )
  }
)

export default createVendorOrdersStep
