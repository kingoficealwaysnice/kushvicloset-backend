import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { getOrdersListWorkflow } from "@medusajs/medusa/core-flows"
import { filterOwned, MarketplaceSecurityError, scopedVendorId } from "../../../security/marketplace-policy"
import { requireVendorAdmin } from "../utils"

function scopeVendor(actorVendorId: string, requested: unknown) {
  try {
    return scopedVendorId(actorVendorId, requested)
  } catch (error) {
    if (error instanceof MarketplaceSecurityError) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message)
    }
    throw error
  }
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const admin = await requireVendorAdmin(req)
  scopeVendor(admin.vendor.id, req.query.vendor_id)
  const orderIds = (admin.vendor.orders || [])
    .map((order: { id?: string }) => order?.id)
    .filter(Boolean)

  if (!orderIds.length) {
    res.json({ orders: [] })
    return
  }

  const { result: orders } = await getOrdersListWorkflow(req.scope).run({
    input: {
      fields: [
        "id",
        "display_id",
        "status",
        "email",
        "currency_code",
        "total",
        "created_at",
        "metadata",
        "items.*",
        "fulfillments.*",
      ],
      variables: {
        filters: { id: orderIds },
      },
    },
  })

  res.json({ orders: filterOwned(orders || [], orderIds) })
}
