import { calculateCommission } from "../modules/commission/calculate.ts"
import {
  canCreateProduct,
  canPublishProduct,
  filterOwned,
  groupCartItemsByVendor,
  ledgerLinesForSale,
  MarketplaceSecurityError,
  commissionIdempotencyKey,
  sanitizeVendorUpdate,
  scopedVendorId,
  settlementDecision,
  toPublicVendor,
  vendorProductCreatePayload,
} from "./marketplace-policy.ts"

type Vendor = {
  id: string
  handle: string
  name: string
  status: "pending" | "approved" | "rejected" | "suspended"
  logo?: string | null
  description?: string | null
  city?: string | null
  gst_number?: string | null
  phone?: string | null
  document_url?: string | null
  payout_destination?: string | null
  adminId: string
}

type Product = {
  id: string
  vendorId: string
  title: string
  status: "draft" | "published"
  metadata: Record<string, unknown>
}

type LedgerLine = { vendorId: string; amount: number; idempotencyKey: string }

type Settlement = { id: string; vendorId: string; amount: number; idempotencyKey: string }

export function createMarketplaceApi() {
  const vendors: Vendor[] = []
  const products: Product[] = []
  const ledger: LedgerLine[] = []
  const settlements: Settlement[] = []
  const commissionKeys = new Set<string>()
  let sequence = 1

  const nextId = (prefix: string) => `${prefix}_${sequence++}`
  const vendorByAdmin = (adminId: string) => vendors.find((vendor) => vendor.adminId === adminId)
  const balanceOf = (vendorId: string) =>
    ledger.filter((line) => line.vendorId === vendorId).reduce((sum, line) => sum + line.amount, 0)

  return {
    vendors,
    products,
    ledger,
    register(input: { adminId: string; name: string; handle: string; gst_number?: string }) {
      const vendor: Vendor = {
        id: nextId("ven"),
        adminId: input.adminId,
        name: input.name,
        handle: input.handle,
        status: "pending",
        gst_number: input.gst_number || null,
      }
      vendors.push(vendor)
      return vendor
    },
    approve(vendorId: string) {
      const vendor = vendors.find((entry) => entry.id === vendorId)
      if (!vendor) return { status: 404, body: { message: "Vendor was not found" } }
      vendor.status = "approved"
      return { status: 200, body: { vendor: { id: vendor.id, status: vendor.status } } }
    },
    listPublic(handle?: string) {
      return {
        status: 200,
        body: {
          vendors: vendors
            .filter((vendor) => vendor.status === "approved" && (!handle || vendor.handle === handle))
            .map(toPublicVendor),
        },
      }
    },
    updateMe(adminId: string, body: unknown) {
      const vendor = vendorByAdmin(adminId)
      if (!vendor) return { status: 401, body: { message: "Vendor login is required" } }
      const parsed = sanitizeVendorUpdate(body)
      if (!parsed.ok) return { status: 400, body: { message: parsed.message } }
      Object.assign(vendor, parsed.data)
      return { status: 200, body: { vendor: { id: vendor.id, status: vendor.status, name: vendor.name } } }
    },
    createProduct(adminId: string, body: { title: string; status?: string; metadata?: Record<string, unknown> }) {
      const vendor = vendorByAdmin(adminId)
      if (!vendor) return { status: 401, body: { message: "Vendor login is required" } }
      if (!canCreateProduct(vendor.status)) {
        return { status: 403, body: { message: "Only approved boutiques can add products" } }
      }
      const safe = vendorProductCreatePayload(body)
      const product: Product = {
        id: nextId("prod"),
        vendorId: vendor.id,
        title: body.title,
        status: safe.status,
        metadata: safe.metadata,
      }
      products.push(product)
      return { status: 201, body: { product } }
    },
    listProducts(adminId: string, requestedVendorId: unknown, queried: Product[] = products) {
      const vendor = vendorByAdmin(adminId)
      if (!vendor) return { status: 401, body: { message: "Vendor login is required" } }
      try {
        scopedVendorId(vendor.id, requestedVendorId)
      } catch (error) {
        if (error instanceof MarketplaceSecurityError) return { status: error.status, body: { message: error.message } }
        throw error
      }
      const ownedIds = products.filter((product) => product.vendorId === vendor.id).map((product) => product.id)
      return { status: 200, body: { products: filterOwned(queried, ownedIds) } }
    },
    earnings(adminId: string, requestedVendorId: unknown) {
      const vendor = vendorByAdmin(adminId)
      if (!vendor) return { status: 401, body: { message: "Vendor login is required" } }
      try {
        scopedVendorId(vendor.id, requestedVendorId)
      } catch (error) {
        if (error instanceof MarketplaceSecurityError) return { status: error.status, body: { message: error.message } }
        throw error
      }
      return { status: 200, body: { vendor_id: vendor.id, balance: balanceOf(vendor.id) } }
    },
    publish(productId: string) {
      const product = products.find((entry) => entry.id === productId)
      if (!product) return { status: 404, body: { message: "Product was not found" } }
      const vendor = vendors.find((entry) => entry.id === product.vendorId)
      if (!canPublishProduct(vendor?.status)) {
        return { status: 403, body: { message: "Approve the boutique before publishing its product" } }
      }
      product.status = "published"
      product.metadata = { ...product.metadata, approval_status: "approved", vendor_id: vendor?.id }
      return { status: 200, body: { product } }
    },
    settle(input: { vendorId: string; amount: number; idempotencyKey: string }) {
      const existing = settlements.find((entry) => entry.idempotencyKey === input.idempotencyKey) || null
      const decision = settlementDecision({
        balance: balanceOf(input.vendorId),
        amount: input.amount,
        existing,
      })
      if (decision.action === "replay") return { status: 200, body: { settlement: decision.settlement } }
      if (decision.action === "reject") return { status: 400, body: { message: decision.message } }
      const settlement = {
        id: nextId("set"),
        vendorId: input.vendorId,
        amount: input.amount,
        idempotencyKey: input.idempotencyKey,
      }
      settlements.push(settlement)
      ledger.push({
        vendorId: input.vendorId,
        amount: -input.amount,
        idempotencyKey: `payout:${input.idempotencyKey}`,
      })
      return { status: 201, body: { settlement } }
    },
    recordSale(input: { parentOrderId: string; vendorId: string; vendorOrderId: string; gross: number; currencyCode: string }) {
      const idempotencyKey = commissionIdempotencyKey(input.parentOrderId, input.vendorId)
      const created = !commissionKeys.has(idempotencyKey)
      if (created) commissionKeys.add(idempotencyKey)
      const amounts = calculateCommission(input.gross, 1500)
      const entry = {
        id: created ? nextId("com") : `existing:${idempotencyKey}`,
        gross_amount: amounts.grossAmount,
        commission_amount: amounts.commissionAmount,
        rate_bps: amounts.rateBps,
      }
      const lines = ledgerLinesForSale({
        created,
        vendorId: input.vendorId,
        currencyCode: input.currencyCode,
        idempotencyKey,
        entry,
      })
      for (const line of lines) {
        ledger.push({ vendorId: line.vendor_id, amount: line.amount, idempotencyKey: line.idempotency_key })
      }
      return { created, lines, balance: balanceOf(input.vendorId) }
    },
    splitCart(items: Array<{ product_id?: string | null; quantity: number }>, vendorByProductId: Record<string, string | undefined>) {
      return groupCartItemsByVendor(items, vendorByProductId)
    },
  }
}
