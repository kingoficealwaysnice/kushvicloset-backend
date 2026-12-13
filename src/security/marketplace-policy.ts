export class MarketplaceSecurityError extends Error {
  status: 400 | 401 | 403 | 404

  constructor(status: 400 | 401 | 403 | 404, message: string) {
    super(message)
    this.status = status
  }
}

const PUBLIC_VENDOR_KEYS = ["id", "handle", "name", "logo", "description", "city"] as const

export function toPublicVendor(vendor: {
  id: string
  handle: string
  name: string
  logo?: string | null
  description?: string | null
  city?: string | null
  gst_number?: string | null
  phone?: string | null
  document_url?: string | null
  payout_destination?: string | null
  status?: string
}) {
  return {
    id: vendor.id,
    handle: vendor.handle,
    name: vendor.name,
    logo: vendor.logo ?? null,
    description: vendor.description ?? null,
    city: vendor.city ?? null,
  }
}

export function publicVendorKeys() {
  return [...PUBLIC_VENDOR_KEYS]
}

const VENDOR_UPDATE_FIELDS = new Set([
  "name",
  "logo",
  "description",
  "gst_number",
  "phone",
  "city",
  "document_url",
  "payout_destination",
])

function httpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:"
  } catch {
    return false
  }
}

export function sanitizeVendorUpdate(body: unknown):
  | { ok: true; data: Record<string, string | null> }
  | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Store profile is invalid" }
  }
  const record = body as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (!VENDOR_UPDATE_FIELDS.has(key)) {
      return { ok: false, message: "Store profile is invalid" }
    }
  }

  const data: Record<string, string | null> = {}
  if ("name" in record) {
    if (typeof record.name !== "string" || record.name.trim().length < 2 || record.name.trim().length > 80) {
      return { ok: false, message: "Store profile is invalid" }
    }
    data.name = record.name.trim()
  }
  for (const key of ["description", "gst_number", "phone", "city", "payout_destination"] as const) {
    if (!(key in record)) continue
    const value = record[key]
    if (value === null || value === "") {
      data[key] = null
      continue
    }
    if (typeof value !== "string") return { ok: false, message: "Store profile is invalid" }
    const max = key === "description" ? 500 : key === "payout_destination" ? 120 : key === "city" ? 80 : 20
    if (value.trim().length > max) return { ok: false, message: "Store profile is invalid" }
    data[key] = value.trim()
  }
  for (const key of ["logo", "document_url"] as const) {
    if (!(key in record)) continue
    const value = record[key]
    if (value === null || value === "") {
      data[key] = null
      continue
    }
    if (typeof value !== "string" || !httpUrl(value)) {
      return { ok: false, message: "Store profile is invalid" }
    }
    data[key] = value
  }
  return { ok: true, data }
}

export function scopedVendorId(actorVendorId: string, requested: unknown) {
  const requestedIds = Array.isArray(requested) ? requested : requested == null || requested === "" ? [] : [requested]
  for (const id of requestedIds) {
    if (typeof id !== "string" || id !== actorVendorId) {
      throw new MarketplaceSecurityError(403, "Vendor isolation violation")
    }
  }
  return actorVendorId
}

export function filterOwned<T extends { id?: string | null }>(rows: T[], ownedIds: Array<string | null | undefined>) {
  const owned = new Set(ownedIds.filter((id): id is string => Boolean(id)))
  return rows.filter((row) => Boolean(row.id) && owned.has(row.id as string))
}

export function canCreateProduct(status: string | null | undefined) {
  return status === "approved"
}

export function canPublishProduct(status: string | null | undefined) {
  return status === "approved"
}

export function vendorCategoryCreatePayload(input: {
  name: string
  handle?: string | null
  description?: string | null
  parent_category_id?: string | null
}) {
  const name = input.name.trim()
  if (name.length < 2 || name.length > 80) {
    throw new MarketplaceSecurityError(400, "Category name must be 2 to 80 characters")
  }
  const handle = (input.handle || name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(handle)) {
    throw new MarketplaceSecurityError(400, "Category name needs a public handle")
  }
  const description = (input.description || "").trim()
  if (description.length > 500) {
    throw new MarketplaceSecurityError(400, "Category description is too long")
  }
  return {
    name,
    handle,
    description,
    is_active: true,
    is_internal: false,
    parent_category_id: input.parent_category_id || null,
  }
}

export function vendorProductCreatePayload<T extends { status?: string; metadata?: Record<string, unknown> | null }>(
  product: T
) {
  const metadata = { ...(product.metadata || {}) }
  delete metadata.vendor_id
  delete metadata.approval_status
  delete metadata.vendor_name
  delete metadata.vendor_handle
  return {
    ...product,
    status: "draft" as const,
    metadata: {
      ...metadata,
      approval_status: "pending",
    },
  }
}

export function settlementDecision(input: {
  balance: number
  amount: number
  existing: { id: string } | null
}) {
  if (input.existing) {
    return { action: "replay" as const, settlement: input.existing }
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    return { action: "reject" as const, message: "Settlement amount must be a positive whole number" }
  }
  if (input.amount > input.balance) {
    return { action: "reject" as const, message: "Settlement amount is higher than the seller balance" }
  }
  return { action: "create" as const }
}

export function groupCartItemsByVendor<T extends { product_id?: string | null }>(
  items: T[] | undefined,
  vendorByProductId: Record<string, string | undefined>
) {
  const groups: Record<string, T[]> = {}
  for (const item of items || []) {
    const productId = item.product_id
    if (!productId) continue
    const vendorId = vendorByProductId[productId]
    if (!vendorId) continue
    groups[vendorId] = [...(groups[vendorId] || []), item]
  }
  return groups
}

export function commissionIdempotencyKey(parentOrderId: string, vendorId: string) {
  return `commission:${parentOrderId}:${vendorId}`
}

export function ledgerLinesForSale(input: {
  created: boolean
  vendorId: string
  currencyCode: string
  idempotencyKey: string
  entry: { id: string; gross_amount: number; commission_amount: number; rate_bps: number }
}) {
  if (!input.created) return []
  return [
    {
      vendor_id: input.vendorId,
      entry_type: "sale" as const,
      amount: input.entry.gross_amount,
      currency_code: input.currencyCode,
      reference_type: "commission_entry",
      reference_id: input.entry.id,
      idempotency_key: `${input.idempotencyKey}:sale`,
      note: "Customer sale",
    },
    {
      vendor_id: input.vendorId,
      entry_type: "commission" as const,
      amount: -input.entry.commission_amount,
      currency_code: input.currencyCode,
      reference_type: "commission_entry",
      reference_id: input.entry.id,
      idempotency_key: `${input.idempotencyKey}:commission`,
      note: `Platform commission ${input.entry.rate_bps} bps`,
    },
  ]
}

export type ApiAccessRule = {
  id: string
  methods: ("GET" | "POST")[]
  matcher: string
  actor: "vendor" | "user" | "public" | "store"
  allowUnregistered?: boolean
}

export const API_ACCESS: ApiAccessRule[] = [
  { id: "vendor-register", methods: ["POST"], matcher: "/vendors", actor: "vendor", allowUnregistered: true },
  { id: "vendor-me", methods: ["GET", "POST"], matcher: "/vendors/me", actor: "vendor" },
  { id: "vendor-products-read", methods: ["GET"], matcher: "/vendors/products", actor: "vendor" },
  { id: "vendor-product-read", methods: ["GET"], matcher: "/vendors/products/:id", actor: "vendor" },
  { id: "vendor-products-write", methods: ["POST"], matcher: "/vendors/products", actor: "vendor" },
  { id: "vendor-product-publish", methods: ["POST"], matcher: "/vendors/products/:id/publish", actor: "vendor" },
  { id: "vendor-catalog", methods: ["GET"], matcher: "/vendors/catalog", actor: "vendor" },
  { id: "vendor-category-write", methods: ["POST"], matcher: "/vendors/categories", actor: "vendor" },
  { id: "vendor-orders", methods: ["GET"], matcher: "/vendors/orders", actor: "vendor" },
  { id: "vendor-earnings", methods: ["GET"], matcher: "/vendors/earnings", actor: "vendor" },
  { id: "vendor-leaderboard", methods: ["GET"], matcher: "/vendors/leaderboard", actor: "vendor" },
  { id: "vendor-reviews", methods: ["GET"], matcher: "/vendors/reviews", actor: "vendor" },
  { id: "vendor-review-reject", methods: ["POST"], matcher: "/vendors/reviews/:id/reject", actor: "vendor" },
  { id: "admin-marketplace", methods: ["GET", "POST"], matcher: "/admin/marketplace/*", actor: "user" },
  { id: "store-vendors", methods: ["GET"], matcher: "/store/vendors", actor: "public" },
  { id: "store-complete-vendor", methods: ["POST"], matcher: "/store/carts/:id/complete-vendor", actor: "store" },
]
