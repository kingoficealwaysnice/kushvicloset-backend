import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { COMMISSION_MODULE } from "../../../modules/commission"
import CommissionModuleService from "../../../modules/commission/service"
import { rankVendors } from "../../../modules/commission/leaderboard"
import { requireVendorAdmin } from "../utils"

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const admin = await requireVendorAdmin(req)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const commission: CommissionModuleService = req.scope.resolve(COMMISSION_MODULE)
  const { data: vendors } = await query.graph({
    entity: "vendor",
    fields: ["id", "name", "handle", "status"],
  })
  const entries = await commission.listCommissionEntries({}, { take: 1000 })
  const rows = rankVendors(vendors || [], entries || [])
  const mine = rows.find((row) => row.vendor_id === admin.vendor.id) || null
  res.json({
    vendor_id: admin.vendor.id,
    mine,
    rows,
    benefit: "commission",
  })
}
