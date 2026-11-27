import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { MARKETPLACE_MODULE } from "../modules/marketplace"
import MarketplaceModuleService from "../modules/marketplace/service"
import { SELLER_PRODUCT_SEED } from "./data/kushvi-catalog"

type SeededProduct = {
  id: string
  handle?: string | null
  metadata?: Record<string, unknown> | null
  vendor?: { id?: string | null } | null
}

export default async function seedSellerProducts({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const marketplace: MarketplaceModuleService = container.resolve(MARKETPLACE_MODULE)
  const seedFile = join(process.cwd(), "src/scripts/data/seller-products.json")
  JSON.parse(readFileSync(seedFile, "utf8"))

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "title", "metadata", "vendor.id"],
  })
  const productsByHandle = new Map<string, SeededProduct>(
    (products as SeededProduct[])
      .filter((product) => product.handle)
      .map((product) => [String(product.handle), product])
  )

  logger.info("Assigning seller-products.json to boutiques...")

  for (const seller of SELLER_PRODUCT_SEED) {
    const [vendor] = await marketplace.listVendors({ handle: seller.handle })
    if (!vendor) {
      throw new Error(`Boutique ${seller.handle} is missing. Run npm run seed:accounts first.`)
    }

    const titles: string[] = []
    for (const item of seller.products) {
      const product = productsByHandle.get(item.handle)
      if (!product) {
        throw new Error(
          `Product ${item.handle} is not in the database. Run npm run seed on a new database first.`
        )
      }
      if (product.vendor?.id && product.vendor.id !== vendor.id) {
        throw new Error(`${item.title} already belongs to a different boutique.`)
      }
      if (!product.vendor?.id) {
        await link.create({
          [MARKETPLACE_MODULE]: { vendor_id: vendor.id },
          [Modules.PRODUCT]: { product_id: product.id },
        })
      }
      await updateProductsWorkflow(container).run({
        input: {
          products: [
            {
              id: product.id,
              metadata: {
                ...(product.metadata || {}),
                vendor_id: seller.catalogKey,
                vendor_name: seller.name,
                vendor_handle: seller.handle,
                approval_status: "approved",
              },
            },
          ],
        },
      })
      titles.push(item.title)
    }

    logger.info(`${seller.name}: ${titles.length} products. ${titles.join("; ")}`)
  }

  logger.info("Finished assigning products from seller-products.json.")
}
