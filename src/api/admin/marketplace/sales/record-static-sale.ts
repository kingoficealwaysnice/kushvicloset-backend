import {
  createOrderPaymentCollectionWorkflow,
  createOrderWorkflow,
  markPaymentCollectionAsPaid,
} from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { COMMISSION_MODULE } from "../../../../modules/commission"
import CommissionModuleService from "../../../../modules/commission/service"
import { calculateCommission } from "../../../../modules/commission/calculate"
import { MARKETPLACE_MODULE } from "../../../../modules/marketplace"
import { SELLER_LEDGER_MODULE } from "../../../../modules/seller-ledger"
import SellerLedgerModuleService from "../../../../modules/seller-ledger/service"
import { commissionIdempotencyKey, ledgerLinesForSale } from "../../../../security/marketplace-policy"

export type StaticSaleItem = {
  product_id: string
  title?: string
  quantity: number
  unit_price: number
  size?: string
  color?: string
}

export type StaticSaleInput = {
  parent_order_id: string
  email?: string | null
  customer_id?: string | null
  currency_code?: string | null
  shipping_address?: {
    name?: string | null
    phone?: string | null
    line1?: string | null
    line2?: string | null
    city?: string | null
    state?: string | null
    pincode?: string | null
  } | null
  items: StaticSaleItem[]
  payment_id?: string | null
  razorpay_order_id?: string | null
  shipping_fee?: number | null
}

type VariantOption = {
  value?: string | null
  option?: { title?: string | null } | null
}

type VariantRow = {
  id?: string | null
  sku?: string | null
  title?: string | null
  options?: VariantOption[] | null
}

type ProductRow = {
  id: string
  title?: string | null
  variants?: VariantRow[] | null
  vendor?: { id?: string | null; name?: string | null } | null
}

export type SellerCalculation = {
  vendor_id: string
  order_id: string
  gross_amount: number
  commission_amount: number
  net_amount: number
  rate_bps: number
}

function whole(value: number, label: string) {
  if (!Number.isInteger(value) || value < 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `${label} must be a non-negative whole number`)
  }
  return value
}

function chooseVariant(product: ProductRow, size?: string, color?: string) {
  const variants = (product.variants || []).filter((variant) => variant.id)
  const wanted = [size, color].map((value) => value?.trim().toLowerCase()).filter(Boolean) as string[]
  const matched = variants.find((variant) => {
    const values = (variant.options || []).map((option) => (option.value || "").trim().toLowerCase())
    return wanted.every((value) => values.includes(value))
  })
  const variant = matched || variants[0]
  if (!variant?.id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Product ${product.id} has no variant`)
  }
  const optionValues: Record<string, string> = {}
  for (const option of variant.options || []) {
    const title = option.option?.title || "Option"
    if (option.value) optionValues[title] = option.value
  }
  return { ...variant, id: variant.id, optionValues }
}

function shippingShares(groups: Map<string, StaticSaleItem[]>, shippingFee: number) {
  const rows = [...groups.entries()].map(([vendorId, items]) => ({
    vendorId,
    weight: items.reduce((sum, item) => sum + item.quantity, 0),
  }))
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0) || 1
  let assigned = 0
  const shares = new Map<string, number>()
  rows.forEach((row, index) => {
    const amount = index === rows.length - 1 ? shippingFee - assigned : Math.round((shippingFee * row.weight) / totalWeight)
    assigned += amount
    shares.set(row.vendorId, amount)
  })
  return shares
}

async function reduceOrderedStock(
  scope: { resolve: (key: string) => any },
  productId: string,
  sku: string | null | undefined,
  quantity: number
) {
  if (quantity <= 0) return
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const inventory = scope.resolve(Modules.INVENTORY)
  const productModule = scope.resolve(Modules.PRODUCT)

  if (sku) {
    const { data } = await query.graph({
      entity: "inventory_item",
      fields: ["id", "location_levels.location_id", "location_levels.stocked_quantity"],
      filters: { sku },
    })
    const item = data?.[0]
    const level = item?.location_levels?.[0]
    if (item?.id && level?.location_id) {
      const current = Number(level.stocked_quantity) || 0
      const next = Math.max(0, current - quantity)
      if (next !== current) {
        await inventory.adjustInventory(item.id, level.location_id, next - current)
      }
    }
  }

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: productId },
  })
  const metadata = { ...(products?.[0]?.metadata || {}) }
  const currentStock = Number(metadata.stock_count)
  if (Number.isFinite(currentStock)) {
    metadata.stock_count = Math.max(0, currentStock - quantity)
    await productModule.updateProducts(productId, { metadata })
  }
}

function addressNames(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0] || "Customer"
  const last = parts.slice(1).join(" ") || "Order"
  return { first_name: first, last_name: last }
}

export async function recordStaticVendorSale(
  scope: { resolve: (key: string) => any },
  input: StaticSaleInput
): Promise<{ replay: boolean; sellers: SellerCalculation[] }> {
  const commissionService: CommissionModuleService = scope.resolve(COMMISSION_MODULE)
  const existing = await commissionService.listCommissionEntries({
    parent_order_id: input.parent_order_id,
  })
  if (existing.length) {
    if (!input.payment_id || !input.razorpay_order_id) {
      return {
        replay: true,
        sellers: existing.map((entry) => ({
          vendor_id: entry.vendor_id,
          order_id: entry.vendor_order_id,
          gross_amount: entry.gross_amount,
          commission_amount: entry.commission_amount,
          net_amount: entry.net_amount,
          rate_bps: entry.rate_bps,
        })),
      }
    }
    return repairRecordedSale(scope, input, existing)
  }

  if (!input.payment_id || !input.razorpay_order_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A payment id and Razorpay order id are required so the payment can be refunded"
    )
  }

  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const productIds = [...new Set(input.items.map((item) => item.product_id))]
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "title", "variants.id", "variants.sku", "variants.title", "variants.options.value", "variants.options.option.title", "vendor.id", "vendor.name"],
    filters: { id: productIds },
  })
  const productById = new Map<string, ProductRow>(
    (products as ProductRow[]).map((product) => [product.id, product])
  )

  const grouped = new Map<string, StaticSaleItem[]>()
  for (const item of input.items) {
    const product = productById.get(item.product_id)
    const vendorId = product?.vendor?.id
    if (!product || !vendorId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Product ${item.product_id} is not assigned to a boutique`
      )
    }
    if (!product.variants?.length) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Product ${item.product_id} has no variant`)
    }
    grouped.set(vendorId, [...(grouped.get(vendorId) || []), item])
  }

  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code"],
  })
  const { data: channels } = await query.graph({
    entity: "sales_channel",
    fields: ["id"],
  })
  const region = regions?.[0]
  const channel = channels?.[0]
  if (!region?.id || !channel?.id) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Region or sales channel is missing")
  }

  const currency = (input.currency_code || region.currency_code || "inr").toLowerCase()
  const ship = input.shipping_address || {}
  const names = addressNames(ship.name || "Customer")
  const address = {
    ...names,
    address_1: ship.line1 || "Address",
    address_2: ship.line2 || undefined,
    city: ship.city || "Bengaluru",
    province: ship.state || "Karnataka",
    postal_code: ship.pincode || "560001",
    country_code: "in",
    phone: ship.phone || undefined,
  }
  const shippingFee = whole(input.shipping_fee || 0, "Shipping")
  const shares = shippingShares(grouped, shippingFee)
  const link = scope.resolve(ContainerRegistrationKeys.LINK)
  const ledgerService: SellerLedgerModuleService = scope.resolve(SELLER_LEDGER_MODULE)
  const sellers: SellerCalculation[] = []

  for (const [vendorId, items] of grouped) {
    const gross = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
    whole(gross, "Gross")
    const rateBps = await commissionService.resolveRateBps(vendorId)
    const amounts = calculateCommission(gross, rateBps)
    const shippingAmount = shares.get(vendorId) || 0
    const vendorName = productById.get(items[0].product_id)?.vendor?.name || ""
    const orderItems = items.map((item) => {
      const product = productById.get(item.product_id)!
      const variant = chooseVariant(product, item.size, item.color)
      return {
        variant_id: variant.id,
        quantity: item.quantity,
        title: item.title || product.title || "Item",
        unit_price: item.unit_price,
        variant_sku: variant.sku || undefined,
        variant_title: variant.title || undefined,
      }
    })

    const { result: order } = await createOrderWorkflow(scope).run({
      input: {
        region_id: region.id,
        sales_channel_id: channel.id,
        customer_id: input.customer_id || undefined,
        email: input.email || "customer@kushvi.test",
        currency_code: currency,
        status: "pending",
        items: orderItems,
        shipping_address: address,
        billing_address: address,
        shipping_methods: shippingAmount
          ? [{ name: "Delhivery", amount: shippingAmount }]
          : undefined,
        metadata: paymentMetadata({
          parentOrderId: input.parent_order_id,
          paymentId: input.payment_id!,
          razorpayOrderId: input.razorpay_order_id!,
          vendorId,
          vendorName,
          gross: amounts.grossAmount,
          commission: amounts.commissionAmount,
          net: amounts.netAmount,
          rateBps: amounts.rateBps,
          shippingAmount,
        }),
      },
    })

    await link.create({
      [MARKETPLACE_MODULE]: { vendor_id: vendorId },
      [Modules.ORDER]: { order_id: order.id },
    })

    await captureRecordedPayment(scope, {
      orderId: order.id,
      amount: amounts.grossAmount + shippingAmount,
      paymentId: input.payment_id!,
      razorpayOrderId: input.razorpay_order_id!,
      parentOrderId: input.parent_order_id,
      vendorId,
    })

    const idempotencyKey = commissionIdempotencyKey(input.parent_order_id, vendorId)
    const { entry, created } = await commissionService.recordSale({
      parentOrderId: input.parent_order_id,
      vendorOrderId: order.id,
      vendorId,
      currencyCode: currency,
      grossAmount: amounts.grossAmount,
      idempotencyKey,
    })
    const lines = ledgerLinesForSale({
      created,
      vendorId,
      currencyCode: currency,
      idempotencyKey,
      entry,
    })
    if (lines.length) {
      await ledgerService.createLedgerEntries(lines)
    }

    for (const item of items) {
      const product = productById.get(item.product_id)
      if (!product) continue
      const variant = chooseVariant(product, item.size, item.color)
      await reduceOrderedStock(scope, product.id, variant.sku, item.quantity)
    }

    sellers.push({
      vendor_id: vendorId,
      order_id: order.id,
      gross_amount: entry.gross_amount,
      commission_amount: entry.commission_amount,
      net_amount: entry.net_amount,
      rate_bps: entry.rate_bps,
    })
  }

  return { replay: false, sellers }
}

function paymentMetadata(input: {
  parentOrderId: string
  paymentId: string
  razorpayOrderId: string
  vendorId: string
  vendorName: string
  gross: number
  commission: number
  net: number
  rateBps: number
  shippingAmount: number
}) {
  return {
    parent_order_id: input.parentOrderId,
    payment_source: input.paymentId.includes("mock") || input.paymentId.includes("static") ? "static_razorpay" : "razorpay",
    razorpay_payment_id: input.paymentId,
    razorpay_order_id: input.razorpayOrderId,
    vendor_id: input.vendorId,
    vendor_name: input.vendorName,
    gross_amount: input.gross,
    commission_amount: input.commission,
    net_amount: input.net,
    rate_bps: input.rateBps,
    shipping_amount: input.shippingAmount,
    refundable_amount: input.gross + input.shippingAmount,
    refunded_amount: 0,
  }
}

async function captureRecordedPayment(
  scope: { resolve: (key: string) => any },
  input: {
    orderId: string
    amount: number
    paymentId: string
    razorpayOrderId: string
    parentOrderId: string
    vendorId: string
  }
) {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "payment_collections.id",
      "payment_collections.status",
      "payment_collections.payments.id",
      "payment_collections.payments.data",
    ],
    filters: { id: input.orderId },
  })
  const order = data?.[0]
  const existing = (order?.payment_collections || []).find((collection: { status?: string }) =>
    collection.status === "captured" || collection.status === "completed"
  )
  let payment = existing?.payments?.[0]
  if (!existing) {
    const created = await createOrderPaymentCollectionWorkflow(scope).run({
      input: { order_id: input.orderId, amount: input.amount },
    })
    const collection = Array.isArray(created.result) ? created.result[0] : created.result
    const paid = await markPaymentCollectionAsPaid(scope).run({
      input: {
        order_id: input.orderId,
        payment_collection_id: collection.id,
      },
    })
    payment = paid.result
  }
  if (!payment?.id) return null
  const paymentModule = scope.resolve(Modules.PAYMENT)
  await paymentModule.updatePayment({
    id: payment.id,
    data: {
      ...(payment.data || {}),
      razorpay_payment_id: input.paymentId,
      razorpay_order_id: input.razorpayOrderId,
      parent_order_id: input.parentOrderId,
      vendor_id: input.vendorId,
    },
  })
  return payment.id as string
}

async function repairRecordedSale(
  scope: { resolve: (key: string) => any },
  input: StaticSaleInput,
  existing: Array<{
    vendor_id: string
    vendor_order_id: string
    gross_amount: number
    commission_amount: number
    net_amount: number
    rate_bps: number
  }>
) {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const orderModule = scope.resolve(Modules.ORDER)
  const productIds = [...new Set(input.items.map((item) => item.product_id))]
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "title", "variants.id", "variants.sku", "variants.title", "variants.options.value", "variants.options.option.title", "vendor.id", "vendor.name"],
    filters: { id: productIds },
  })
  const productById = new Map<string, ProductRow>((products as ProductRow[]).map((product) => [product.id, product]))
  const grouped = new Map<string, StaticSaleItem[]>()
  for (const item of input.items) {
    const vendorId = productById.get(item.product_id)?.vendor?.id
    if (!vendorId) continue
    grouped.set(vendorId, [...(grouped.get(vendorId) || []), item])
  }
  const shares = shippingShares(grouped, whole(input.shipping_fee || 0, "Shipping"))
  const ship = input.shipping_address
  const address = ship?.line1 || ship?.pincode
    ? {
        ...addressNames(ship.name || "Customer"),
        address_1: ship.line1 || "Address",
        address_2: ship.line2 || undefined,
        city: ship.city || "Bengaluru",
        province: ship.state || "Karnataka",
        postal_code: ship.pincode || "560001",
        country_code: "in",
        phone: ship.phone || undefined,
      }
    : null

  for (const entry of existing) {
    const items = grouped.get(entry.vendor_id) || []
    const { data } = await query.graph({
      entity: "order",
      fields: ["id", "items.id", "items.product_id", "shipping_methods.id", "metadata"],
      filters: { id: entry.vendor_order_id },
    })
    const order = data?.[0]
    if (!order) continue
    for (const item of items) {
      const product = productById.get(item.product_id)
      const line = (order.items || []).find((row: { product_id?: string }) => row.product_id === item.product_id)
      if (!product || !line?.id) continue
      const variant = chooseVariant(product, item.size, item.color)
      await orderModule.updateOrderLineItems(line.id, {
        variant_id: variant.id,
        variant_sku: variant.sku || null,
        variant_title: variant.title || null,
        variant_option_values: variant.optionValues,
      })
    }
    const shippingAmount = shares.get(entry.vendor_id) || 0
    if (!order.shipping_methods?.length && shippingAmount > 0) {
      await orderModule.createOrderShippingMethods(order.id, [
        { name: "Delhivery", amount: shippingAmount, order_id: order.id },
      ])
    }
    const vendorName = items[0] ? productById.get(items[0].product_id)?.vendor?.name || "" : ""
    await orderModule.updateOrders(order.id, {
      ...(address ? { billing_address: address, shipping_address: address } : {}),
      metadata: {
        ...(order.metadata || {}),
        ...paymentMetadata({
          parentOrderId: input.parent_order_id,
          paymentId: input.payment_id!,
          razorpayOrderId: input.razorpay_order_id!,
          vendorId: entry.vendor_id,
          vendorName,
          gross: entry.gross_amount,
          commission: entry.commission_amount,
          net: entry.net_amount,
          rateBps: entry.rate_bps,
          shippingAmount,
        }),
      },
    })
    await captureRecordedPayment(scope, {
      orderId: order.id,
      amount: entry.gross_amount + shippingAmount,
      paymentId: input.payment_id!,
      razorpayOrderId: input.razorpay_order_id!,
      parentOrderId: input.parent_order_id,
      vendorId: entry.vendor_id,
    })
  }

  return {
    replay: true,
    sellers: existing.map((entry) => ({
      vendor_id: entry.vendor_id,
      order_id: entry.vendor_order_id,
      gross_amount: entry.gross_amount,
      commission_amount: entry.commission_amount,
      net_amount: entry.net_amount,
      rate_bps: entry.rate_bps,
    })),
  }
}
