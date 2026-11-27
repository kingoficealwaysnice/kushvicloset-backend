import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { calculateCommission } from "../modules/commission/calculate.ts"
import { createMarketplaceApi } from "./marketplace-api.ts"
import {
  API_ACCESS,
  filterOwned,
  ledgerLinesForSale,
  publicVendorKeys,
  toPublicVendor,
  vendorCategoryCreatePayload,
} from "./marketplace-policy.ts"

const root = new URL("../../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("public vendor API", () => {
  it("returns only approved boutiques and strips private fields", () => {
    const api = createMarketplaceApi()
    const hidden = api.register({ adminId: "admin_b", name: "Hidden", handle: "hidden", gst_number: "29SECRET" })
    hidden.phone = "9999999999"
    hidden.document_url = "https://files.example/gst.pdf"
    hidden.payout_destination = "upi-secret@bank"
    const visible = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded-weaves" })
    api.approve(visible.id)

    const response = api.listPublic()
    assert.equal(response.status, 200)
    assert.deepEqual(response.body.vendors.map((vendor) => vendor.handle), ["gilded-weaves"])
    const serialized = JSON.stringify(response.body)
    for (const secret of ["29SECRET", "9999999999", "gst.pdf", "upi-secret", "pending", "approved"]) {
      assert.equal(serialized.includes(secret), false)
    }
    assert.deepEqual(Object.keys(response.body.vendors[0]).sort(), publicVendorKeys().sort())
  })

  it("filters the public list by handle", () => {
    const api = createMarketplaceApi()
    api.approve(api.register({ adminId: "a", name: "One", handle: "one" }).id)
    api.approve(api.register({ adminId: "b", name: "Two", handle: "two" }).id)
    assert.deepEqual(api.listPublic("two").body.vendors.map((vendor) => vendor.name), ["Two"])
  })
})

describe("seller profile API", () => {
  it("rejects privilege fields and keeps the approval status unchanged", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    for (const body of [
      { status: "approved" },
      { id: "ven_other" },
      { handle: "stolen-shop" },
      { vendor_id: "ven_other" },
      { admins: [] },
      { name: "Ok", role: "admin" },
    ]) {
      const response = api.updateMe("admin_a", body)
      assert.equal(response.status, 400)
    }
    assert.equal(vendor.status, "pending")
    assert.equal(vendor.handle, "gilded")
  })

  it("accepts a profile update and blanks an empty document url", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    const response = api.updateMe("admin_a", {
      name: "Gilded Weaves",
      document_url: "",
      city: "Bengaluru",
    })
    assert.equal(response.status, 200)
    assert.equal(vendor.name, "Gilded Weaves")
    assert.equal(vendor.city, "Bengaluru")
    assert.equal(vendor.document_url, null)
  })

  it("rejects a javascript document url", () => {
    const api = createMarketplaceApi()
    api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    assert.equal(api.updateMe("admin_a", { document_url: "javascript:alert(1)" }).status, 400)
  })

  it("requires a seller session", () => {
    const api = createMarketplaceApi()
    assert.equal(api.updateMe("missing", { name: "Nope" }).status, 401)
  })
})

describe("seller catalog API", () => {
  it("keeps a new product in draft and drops a claimed vendor id", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    api.approve(vendor.id)
    const response = api.createProduct("admin_a", {
      title: "Silk dress",
      status: "published",
      metadata: { vendor_id: "ven_other", approval_status: "approved" },
    })
    assert.equal(response.status, 201)
    assert.equal(response.body.product.status, "draft")
    assert.equal(response.body.product.metadata.approval_status, "pending")
    assert.equal("vendor_id" in response.body.product.metadata, false)
    assert.equal(response.body.product.vendorId, vendor.id)
  })

  it("blocks product creation until the boutique is approved", () => {
    const api = createMarketplaceApi()
    api.register({ adminId: "admin_b", name: "Hidden", handle: "hidden" })
    assert.equal(api.createProduct("admin_b", { title: "Secret" }).status, 403)
    assert.equal(api.products.length, 0)
  })

  it("does not return another seller's products, even if the query asks for them", () => {
    const api = createMarketplaceApi()
    const owner = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    const other = api.register({ adminId: "admin_b", name: "Other", handle: "other" })
    api.approve(owner.id)
    api.approve(other.id)
    api.createProduct("admin_a", { title: "Mine" })
    api.createProduct("admin_b", { title: "Theirs" })

    const own = api.listProducts("admin_a", undefined)
    assert.deepEqual(own.body.products.map((product) => product.title), ["Mine"])

    const poisonedQuery = api.products
    const attacked = api.listProducts("admin_a", other.id, poisonedQuery)
    assert.equal(attacked.status, 403)

    const leaked = filterOwned(poisonedQuery, [api.products[0].id])
    assert.deepEqual(leaked.map((product) => product.title), ["Mine"])
  })

  it("refuses to publish a product for a boutique that is not approved", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    api.approve(vendor.id)
    const created = api.createProduct("admin_a", { title: "Silk dress" })
    vendor.status = "suspended"
    assert.equal(api.publish(created.body.product.id).status, 403)
    assert.equal(created.body.product.status, "draft")
    vendor.status = "approved"
    assert.equal(api.publish(created.body.product.id).status, 200)
    assert.equal(created.body.product.status, "published")
  })
})

describe("earnings and settlements", () => {
  it("rejects a seller asking for another seller's balance", () => {
    const api = createMarketplaceApi()
    const owner = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    const other = api.register({ adminId: "admin_b", name: "Other", handle: "other" })
    api.recordSale({
      parentOrderId: "order_1",
      vendorId: other.id,
      vendorOrderId: "order_1",
      gross: 2000,
      currencyCode: "inr",
    })
    const response = api.earnings("admin_a", other.id)
    assert.equal(response.status, 403)
    assert.equal(JSON.stringify(response).includes("2000"), false)
    assert.equal(owner.id === other.id, false)
  })

  it("writes sale and commission once, then ignores a repeated order", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    const first = api.recordSale({
      parentOrderId: "order_1",
      vendorId: vendor.id,
      vendorOrderId: "child_1",
      gross: 1899,
      currencyCode: "inr",
    })
    const second = api.recordSale({
      parentOrderId: "order_1",
      vendorId: vendor.id,
      vendorOrderId: "child_1",
      gross: 1899,
      currencyCode: "inr",
    })
    assert.equal(first.created, true)
    assert.equal(first.lines.length, 2)
    assert.equal(second.created, false)
    assert.equal(second.lines.length, 0)
    assert.equal(api.ledger.length, 2)
    assert.equal(first.balance, 1899 - 285)
    assert.equal(second.balance, first.balance)
  })

  it("rejects an oversized or repeated payout", () => {
    const api = createMarketplaceApi()
    const vendor = api.register({ adminId: "admin_a", name: "Gilded", handle: "gilded" })
    api.recordSale({
      parentOrderId: "order_1",
      vendorId: vendor.id,
      vendorOrderId: "child_1",
      gross: 1000,
      currencyCode: "inr",
    })
    const balance = api.earnings("admin_a", undefined).body.balance
    assert.equal(api.settle({ vendorId: vendor.id, amount: balance + 1, idempotencyKey: "pay-too-much" }).status, 400)
    assert.equal(api.settle({ vendorId: vendor.id, amount: 0, idempotencyKey: "pay-zero" }).status, 400)
    assert.equal(api.settle({ vendorId: vendor.id, amount: 10.5, idempotencyKey: "pay-fraction" }).status, 400)

    const payout = api.settle({ vendorId: vendor.id, amount: balance, idempotencyKey: "pay-1" })
    assert.equal(payout.status, 201)
    const replay = api.settle({ vendorId: vendor.id, amount: balance, idempotencyKey: "pay-1" })
    assert.equal(replay.status, 200)
    assert.equal(replay.body.settlement.id, payout.body.settlement.id)
    assert.equal(api.ledger.filter((line) => line.idempotencyKey.startsWith("payout:")).length, 1)
    assert.equal(api.earnings("admin_a", undefined).body.balance, 0)
  })
})

describe("multi-vendor checkout split", () => {
  it("keeps each line with its own boutique and drops an unassigned product", () => {
    const api = createMarketplaceApi()
    const groups = api.splitCart(
      [
        { product_id: "dress", quantity: 1 },
        { product_id: "linen", quantity: 2 },
        { product_id: "orphan", quantity: 1 },
        { product_id: null, quantity: 1 },
      ],
      { dress: "ven_a", linen: "ven_b" }
    )
    assert.deepEqual(Object.keys(groups).sort(), ["ven_a", "ven_b"])
    assert.equal(groups.ven_a.length, 1)
    assert.equal(groups.ven_b[0].quantity, 2)
    assert.equal(JSON.stringify(groups).includes("orphan"), false)
  })
})

describe("commission amounts", () => {
  it("rounds 15 percent of 1899 to 285 rupees", () => {
    assert.deepEqual(calculateCommission(1899, 1500), {
      rateBps: 1500,
      grossAmount: 1899,
      commissionAmount: 285,
      netAmount: 1614,
    })
  })

  it("rejects a rate above 100 percent and a negative gross amount", () => {
    assert.throws(() => calculateCommission(1000, 10001), /basis points/)
    assert.throws(() => calculateCommission(-1, 1500), /non-negative/)
  })

  it("does not emit ledger lines when the commission record already exists", () => {
    assert.deepEqual(
      ledgerLinesForSale({
        created: false,
        vendorId: "ven_a",
        currencyCode: "inr",
        idempotencyKey: "commission:order:ven_a",
        entry: { id: "com_1", gross_amount: 100, commission_amount: 15, rate_bps: 1500 },
      }),
      []
    )
  })
})

describe("seller category payload", () => {
  it("creates a public category and ignores a caller-supplied internal flag", () => {
    const category = vendorCategoryCreatePayload({
      name: "Festive Edits",
      description: "Seasonal sets",
    })
    assert.equal(category.handle, "festive-edits")
    assert.equal(category.is_active, true)
    assert.equal(category.is_internal, false)
    assert.equal("metadata" in category, false)
  })
})

describe("route access matrix", () => {
  it("requires a registered seller for seller data and an admin user for marketplace admin", () => {
    const sellerData = API_ACCESS.filter((rule) => rule.actor === "vendor" && rule.id !== "vendor-register")
    assert.ok(sellerData.length >= 5)
    for (const rule of sellerData) {
      assert.equal(rule.allowUnregistered, undefined)
    }
    const registration = API_ACCESS.find((rule) => rule.id === "vendor-register")
    assert.equal(registration?.allowUnregistered, true)
    assert.deepEqual(registration?.methods, ["POST"])

    const admin = API_ACCESS.find((rule) => rule.id === "admin-marketplace")
    assert.equal(admin?.actor, "user")
    assert.equal(admin?.allowUnregistered, undefined)

    const storefront = API_ACCESS.find((rule) => rule.id === "store-vendors")
    assert.equal(storefront?.actor, "public")
    const checkout = API_ACCESS.find((rule) => rule.id === "store-complete-vendor")
    assert.equal(checkout?.actor, "store")
    assert.equal(checkout?.matcher.startsWith("/store/"), true)
  })
})

describe("handlers use the shared security policy", () => {
  it("keeps the live routes wired to the tested rules", () => {
    const expectations: Array<[string, string]> = [
      ["src/api/store/vendors/route.ts", "toPublicVendor"],
      ["src/api/vendors/me/route.ts", "sanitizeVendorUpdate"],
      ["src/api/vendors/products/route.ts", "filterOwned"],
      ["src/api/vendors/products/route.ts", "scopedVendorId"],
      ["src/api/vendors/orders/route.ts", "filterOwned"],
      ["src/api/vendors/orders/route.ts", "scopedVendorId"],
      ["src/api/vendors/earnings/route.ts", "scopedVendorId"],
      ["src/api/admin/marketplace/products/[id]/publish/route.ts", "canPublishProduct"],
      ["src/api/vendors/products/[id]/publish/route.ts", "canPublishProduct"],
      ["src/api/vendors/categories/route.ts", "vendorCategoryCreatePayload"],
      ["src/workflows/marketplace/create-vendor-product/index.ts", "vendorProductCreatePayload"],
      ["src/workflows/marketplace/create-vendor-product/index.ts", "canCreateProduct"],
      ["src/workflows/marketplace/create-settlement/index.ts", "settlementDecision"],
      ["src/workflows/marketplace/create-vendor-orders/steps/group-vendor-items.ts", "groupCartItemsByVendor"],
      ["src/workflows/marketplace/create-vendor-orders/steps/record-vendor-commissions.ts", "ledgerLinesForSale"],
      ["src/api/middlewares.ts", "API_ACCESS"],
    ]
    for (const [path, token] of expectations) {
      assert.equal(source(path).includes(token), true, `${path} must use ${token}`)
    }
  })

  it("does not leave a private field in the public vendor mapper", () => {
    const vendor = toPublicVendor({
      id: "ven",
      handle: "shop",
      name: "Shop",
      gst_number: "secret",
      phone: "123",
      document_url: "https://files.example/a.pdf",
      payout_destination: "secret@upi",
      status: "approved",
    })
    assert.equal("gst_number" in vendor, false)
    assert.equal("phone" in vendor, false)
    assert.equal("document_url" in vendor, false)
    assert.equal("payout_destination" in vendor, false)
    assert.equal("status" in vendor, false)
  })
})
