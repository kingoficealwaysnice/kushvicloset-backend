import { readFileSync } from "node:fs"
import { join } from "node:path"

export type CatalogColor = {
  name: string
  hex: string
}

export type CatalogProduct = {
  storefrontId: string
  title: string
  handle: string
  description: string
  /** Selling price in INR, same number shown on the storefront. */
  price: number
  /** Strikethrough price in INR. */
  originalPrice: number
  category: "tops" | "dresses" | "co-ords" | "bottoms" | "ethnic" | "accessories"
  tags: string[]
  sizes: string[]
  colors: CatalogColor[]
  images: string[]
  aiAvatarImage: string | null
  stockCount: number
  vendorId: string
  isFeatured: boolean
  pinterestInspired: boolean
}

export type SellerProductSeed = {
  handle: string
  name: string
  email: string
  catalogKey: string
  products: Omit<CatalogProduct, "vendorId">[]
}

export const KUSHVI_CATEGORIES: {
  name: string
  handle: CatalogProduct["category"]
}[] = [
  { name: "Tops", handle: "tops" },
  { name: "Dresses", handle: "dresses" },
  { name: "Co-ords", handle: "co-ords" },
  { name: "Bottoms", handle: "bottoms" },
  { name: "Ethnic", handle: "ethnic" },
  { name: "Accessories", handle: "accessories" },
]

const seedPath = join(process.cwd(), "src/scripts/data/seller-products.json")
const sellerSeed = JSON.parse(readFileSync(seedPath, "utf8")) as {
  sellers: SellerProductSeed[]
}

export const SELLER_PRODUCT_SEED = sellerSeed.sellers

/**
 * Catalog from seller-products.json, newest-first, matching the home page.
 */
export const KUSHVI_PRODUCTS: CatalogProduct[] = SELLER_PRODUCT_SEED.flatMap((seller) =>
  seller.products.map((product) => ({
    ...product,
    vendorId: seller.catalogKey,
  }))
).sort((left, right) =>
  left.storefrontId.localeCompare(right.storefrontId, undefined, { numeric: true })
)
