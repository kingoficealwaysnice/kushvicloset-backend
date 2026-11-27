import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import createVendorOrdersWorkflow from "../../../../../workflows/marketplace/create-vendor-orders"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { result } = await createVendorOrdersWorkflow(req.scope).run({
    input: { cart_id: req.params.id },
  })

  res.json({
    order: result.order,
    vendor_orders: result.vendorOrders,
  })
}
