import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MARKETPLACE_MODULE } from "../../../../modules/marketplace"
import MarketplaceModuleService from "../../../../modules/marketplace/service"

export type CreateVendorStepInput = {
  name: string
  handle: string
  logo?: string | null
  description?: string | null
  gst_number?: string | null
  phone?: string | null
  city?: string | null
  document_url?: string | null
  payout_destination?: string | null
}

const createVendorStep = createStep(
  "create-vendor",
  async (vendorData: CreateVendorStepInput, { container }) => {
    const marketplaceModuleService: MarketplaceModuleService =
      container.resolve(MARKETPLACE_MODULE)

    const vendor = await marketplaceModuleService.createVendors({
      ...vendorData,
      status: "pending",
    })

    return new StepResponse(vendor, vendor.id)
  },
  async (vendorId, { container }) => {
    if (!vendorId) {
      return
    }
    const marketplaceModuleService: MarketplaceModuleService =
      container.resolve(MARKETPLACE_MODULE)
    await marketplaceModuleService.deleteVendors(vendorId)
  }
)

export default createVendorStep
