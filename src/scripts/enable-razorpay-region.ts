import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateRegionsWorkflow } from "@medusajs/medusa/core-flows"
import { RAZORPAY_PROVIDER_ID } from "../modules/razorpay/ids"

type RegionRow = {
  id: string
  name?: string
  payment_providers?: Array<{ id?: string | null }> | null
}

export default async function enableRazorpayRegion({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const key = process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_TEST
  if (!key?.trim()) {
    logger.info("Razorpay keys are not set, so no region was changed.")
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "region",
    fields: ["id", "name", "payment_providers.id"],
  })

  for (const region of data as RegionRow[]) {
    const current = (region.payment_providers || []).map((provider) => provider.id).filter((id): id is string => Boolean(id))
    if (current.includes(RAZORPAY_PROVIDER_ID)) {
      logger.info(`Razorpay is already enabled for ${region.name || region.id}.`)
      continue
    }
    await updateRegionsWorkflow(container).run({
      input: {
        selector: { id: region.id },
        update: { payment_providers: [...current, RAZORPAY_PROVIDER_ID] },
      },
    })
    logger.info(`Enabled Razorpay for ${region.name || region.id}.`)
  }
}
