import { CreateInventoryLevelInput, ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductTagsWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateProductsWorkflow,
  updateStoresStep,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { COMMISSION_MODULE } from "../modules/commission"
import CommissionModuleService from "../modules/commission/service"
import { MARKETPLACE_MODULE } from "../modules/marketplace"
import MarketplaceModuleService from "../modules/marketplace/service"
import {
  CatalogProduct,
  KUSHVI_CATEGORIES,
  KUSHVI_PRODUCTS,
} from "./data/kushvi-catalog"
import seedLocalAccounts from "./seed-local-accounts"
import { RAZORPAY_PROVIDER_ID } from "../modules/razorpay/ids"

const INDIA = "in"
const CURRENCY = "inr"
const SHIPPING_FEE_INR = 99

const updateStoreCurrencies = createWorkflow(
  "update-store-currencies",
  (input: {
    supported_currencies: { currency_code: string; is_default?: boolean }[]
    store_id: string
  }) => {
    const normalizedInput = transform({ input }, (data) => {
      return {
        selector: { id: data.input.store_id },
        update: {
          supported_currencies: data.input.supported_currencies.map(
            (currency) => {
              return {
                currency_code: currency.currency_code,
                is_default: currency.is_default ?? false,
              }
            }
          ),
        },
      }
    })

    const stores = updateStoresStep(normalizedInput)

    return new WorkflowResponse(stores)
  }
)

function variantSku(product: CatalogProduct, size: string, color: string) {
  const sizeCode = size.replace(/\s+/g, "").toUpperCase()
  const colorCode = color.replace(/\s+/g, "").toUpperCase()
  return `${product.storefrontId}-${sizeCode}-${colorCode}`.toUpperCase()
}

function toMedusaProduct(
  product: CatalogProduct,
  categoryId: string,
  salesChannelId: string,
  shippingProfileId: string,
  tagIdByValue: Map<string, string>
) {
  return {
    title: product.title,
    handle: product.handle,
    description: product.description,
    status: ProductStatus.PUBLISHED,
    weight: product.category === "accessories" ? 80 : 400,
    thumbnail: product.images[0],
    shipping_profile_id: shippingProfileId,
    category_ids: [categoryId],
    images: product.images.map((url) => ({ url })),
    tag_ids: product.tags.map((value) => {
      const tagId = tagIdByValue.get(value)
      if (!tagId) {
        throw new Error(`Missing tag ${value}`)
      }
      return tagId
    }),
    metadata: {
      storefront_id: product.storefrontId,
      original_price: product.originalPrice,
      is_featured: product.isFeatured,
      pinterest_inspired: product.pinterestInspired,
      ai_avatar_image: product.aiAvatarImage,
      vendor_id: product.vendorId,
      stock_count: product.stockCount,
      colors: product.colors,
    },
    options: [
      { title: "Size", values: product.sizes },
      { title: "Color", values: product.colors.map((color) => color.name) },
    ],
    variants: product.sizes.flatMap((size) =>
      product.colors.map((color) => ({
        title: `${size} / ${color.name}`,
        sku: variantSku(product, size, color.name),
        manage_inventory: true,
        options: {
          Size: size,
          Color: color.name,
        },
        prices: [
          {
            amount: product.price,
            currency_code: CURRENCY,
          },
        ],
      }))
    ),
    sales_channels: [{ id: salesChannelId }],
  }
}

export default async function seedDemoData({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fulfillmentModuleService = container.resolve(Modules.FULFILLMENT)
  const salesChannelModuleService = container.resolve(Modules.SALES_CHANNEL)
  const storeModuleService = container.resolve(Modules.STORE)

  logger.info("Seeding Kushvi Closet store data...")
  const [store] = await storeModuleService.listStores()

  let defaultSalesChannel = await salesChannelModuleService.listSalesChannels({
    name: "Default Sales Channel",
  })

  if (!defaultSalesChannel.length) {
    const { result: salesChannelResult } = await createSalesChannelsWorkflow(
      container
    ).run({
      input: {
        salesChannelsData: [{ name: "Default Sales Channel" }],
      },
    })
    defaultSalesChannel = salesChannelResult
  }

  await updateStoreCurrencies(container).run({
    input: {
      store_id: store.id,
      supported_currencies: [
        {
          currency_code: CURRENCY,
          is_default: true,
        },
      ],
    },
  })

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        name: "Kushvi Closet",
        default_sales_channel_id: defaultSalesChannel[0].id,
      },
    },
  })

  logger.info("Seeding India region...")
  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "India",
          currency_code: CURRENCY,
          countries: [INDIA],
          payment_providers: (process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_TEST)
            ? ["pp_system_default", RAZORPAY_PROVIDER_ID]
            : ["pp_system_default"],
        },
      ],
    },
  })
  const region = regionResult[0]
  logger.info("Finished seeding regions.")

  logger.info("Seeding tax regions...")
  await createTaxRegionsWorkflow(container).run({
    input: [
      {
        country_code: INDIA,
        provider_id: "tp_system",
      },
    ],
  })
  logger.info("Finished seeding tax regions.")

  logger.info("Seeding stock location...")
  const { result: stockLocationResult } = await createStockLocationsWorkflow(
    container
  ).run({
    input: {
      locations: [
        {
          name: "Kushvi Bengaluru",
          address: {
            city: "Bengaluru",
            country_code: "IN",
            address_1: "Kushvi Closet Warehouse",
          },
        },
      ],
    },
  })
  const stockLocation = stockLocationResult[0]

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        default_location_id: stockLocation.id,
      },
    },
  })

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_provider_id: "manual_manual",
    },
  })

  logger.info("Seeding fulfillment data...")
  const shippingProfiles = await fulfillmentModuleService.listShippingProfiles({
    type: "default",
  })
  let shippingProfile = shippingProfiles.length ? shippingProfiles[0] : null

  if (!shippingProfile) {
    const { result: shippingProfileResult } =
      await createShippingProfilesWorkflow(container).run({
        input: {
          data: [
            {
              name: "Default Shipping Profile",
              type: "default",
            },
          ],
        },
      })
    shippingProfile = shippingProfileResult[0]
  }

  if (!shippingProfile) {
    throw new Error("Default shipping profile was not created")
  }

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: "Kushvi India delivery",
    type: "shipping",
    service_zones: [
      {
        name: "India",
        geo_zones: [
          {
            country_code: INDIA,
            type: "country",
          },
        ],
      },
    ],
  })

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_set_id: fulfillmentSet.id,
    },
  })

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Standard Shipping",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: "Standard",
          description: "Delivery across India in 3-5 days.",
          code: "standard",
        },
        prices: [
          {
            currency_code: CURRENCY,
            amount: SHIPPING_FEE_INR,
          },
          {
            region_id: region.id,
            amount: SHIPPING_FEE_INR,
          },
        ],
        rules: [
          {
            attribute: "enabled_in_store",
            value: "true",
            operator: "eq",
          },
          {
            attribute: "is_return",
            value: "false",
            operator: "eq",
          },
        ],
      },
    ],
  })
  logger.info("Finished seeding fulfillment data.")

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: {
      id: stockLocation.id,
      add: [defaultSalesChannel[0].id],
    },
  })
  logger.info("Finished seeding stock location data.")

  logger.info("Seeding publishable API key...")
  const { data: existingKeys } = await query.graph({
    entity: "api_key",
    fields: ["id"],
    filters: {
      type: "publishable",
    },
  })

  let publishableApiKey = existingKeys?.[0] as { id: string } | undefined

  if (!publishableApiKey) {
    const {
      result: [publishableApiKeyResult],
    } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          {
            title: "Kushvi Storefront",
            type: "publishable",
            created_by: "",
          },
        ],
      },
    })
    publishableApiKey = publishableApiKeyResult
  }

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: {
      id: publishableApiKey.id,
      add: [defaultSalesChannel[0].id],
    },
  })
  logger.info("Finished seeding publishable API key data.")

  logger.info("Seeding Kushvi catalog...")
  const tagValues = [
    ...new Set(KUSHVI_PRODUCTS.flatMap((product) => product.tags)),
  ]
  const { result: tagResult } = await createProductTagsWorkflow(container).run({
    input: {
      product_tags: tagValues.map((value) => ({ value })),
    },
  })
  const tagIdByValue = new Map(tagResult.map((tag) => [tag.value, tag.id]))

  const { result: categoryResult } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: {
      product_categories: KUSHVI_CATEGORIES.map((category) => ({
        name: category.name,
        handle: category.handle,
        is_active: true,
      })),
    },
  })

  const categoryIdByHandle = new Map(
    categoryResult.map((category) => [category.handle, category.id])
  )

  const stockBySku = new Map<string, number>()
  for (const product of KUSHVI_PRODUCTS) {
    for (const size of product.sizes) {
      for (const color of product.colors) {
        stockBySku.set(
          variantSku(product, size, color.name),
          product.stockCount
        )
      }
    }
  }

  // Insert oldest first so prod-1 (newest on the storefront) is created last.
  const productsOldestFirst = [...KUSHVI_PRODUCTS].reverse()

  await createProductsWorkflow(container).run({
    input: {
      products: productsOldestFirst.map((product) => {
        const categoryId = categoryIdByHandle.get(product.category)
        if (!categoryId) {
          throw new Error(`Missing category for ${product.category}`)
        }
        return toMedusaProduct(
          product,
          categoryId,
          defaultSalesChannel[0].id,
          shippingProfile.id,
          tagIdByValue
        )
      }),
    },
  })
  logger.info(`Finished seeding ${KUSHVI_PRODUCTS.length} products.`)

  logger.info("Seeding inventory levels...")
  const { data: inventoryItems } = await query.graph({
    entity: "inventory_item",
    fields: ["id", "sku"],
  })

  const inventoryLevels: CreateInventoryLevelInput[] = []
  for (const inventoryItem of inventoryItems) {
    const sku = inventoryItem.sku as string | null
    const stockedQuantity = sku ? stockBySku.get(sku) : undefined
    if (stockedQuantity == null) {
      continue
    }
    inventoryLevels.push({
      location_id: stockLocation.id,
      stocked_quantity: stockedQuantity,
      inventory_item_id: inventoryItem.id,
    })
  }

  if (!inventoryLevels.length) {
    throw new Error(
      "No inventory items matched catalog SKUs. Variants were created without stock."
    )
  }

  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: inventoryLevels,
    },
  })

  logger.info(
    `Finished seeding inventory for ${inventoryLevels.length} variants.`
  )

  logger.info("Seeding marketplace boutiques...")
  const marketplace: MarketplaceModuleService = container.resolve(MARKETPLACE_MODULE)
  const shops = [
    {
      key: "vend-1",
      handle: "gilded-weaves",
      name: "Gilded Weaves India",
      city: "Bengaluru",
      description: "Satin, silk, and occasion wear.",
    },
    {
      key: "vend-2",
      handle: "pastel-couture",
      name: "Pastel Couture Labs",
      city: "Delhi",
      description: "Linen sets and pastel daywear.",
    },
    {
      key: "vend-3",
      handle: "ivory-loom",
      name: "Ivory Loom Studio",
      city: "Mumbai",
      description: "Ethnic sets and accessories.",
    },
  ]
  const vendorsByKey = new Map<string, { id: string; name: string; handle: string }>()

  for (const shop of shops) {
    const [existing] = await marketplace.listVendors({ handle: shop.handle })
    const vendor =
      existing ||
      (await marketplace.createVendors({
        handle: shop.handle,
        name: shop.name,
        city: shop.city,
        description: shop.description,
        status: "approved",
      }))
    vendorsByKey.set(shop.key, vendor)
  }

  const { data: seededProducts } = await query.graph({
    entity: "product",
    fields: ["id", "metadata", "vendor.id"],
  })

  for (const product of seededProducts) {
    const catalogVendorId = String(product.metadata?.vendor_id || "")
    const vendor = vendorsByKey.get(catalogVendorId)
    if (!vendor) {
      continue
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
              vendor_name: vendor.name,
              vendor_handle: vendor.handle,
              approval_status: "approved",
            },
          },
        ],
      },
    })
  }

  const commission: CommissionModuleService = container.resolve(COMMISSION_MODULE)
  const [platformRule] = await commission.listCommissionRules({
    name: "Platform default",
  })
  if (!platformRule) {
    await commission.createCommissionRules({
      name: "Platform default",
      rate_bps: 1500,
      is_active: true,
    })
  }

  logger.info("Finished seeding marketplace boutiques and a 15% platform commission.")

  const { data: publishableKeys } = await query.graph({
    entity: "api_key",
    fields: ["id", "token", "title", "type"],
    filters: { type: "publishable" },
  })
  const publishableKey = publishableKeys.find((key) => key.token) || publishableKeys[0]
  if (publishableKey?.token) {
    logger.info(`Publishable key: ${publishableKey.token}`)
  }
  logger.info(`India region id: ${region.id}`)

  if (process.env.NODE_ENV === "production") {
    logger.info("Skipping local-only portal accounts in production.")
  } else {
    await seedLocalAccounts({ container, args: [] })
  }
}
