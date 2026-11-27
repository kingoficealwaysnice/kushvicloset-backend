export const VENDOR_PRODUCT_FIELDS = [
  "id",
  "title",
  "subtitle",
  "handle",
  "description",
  "status",
  "thumbnail",
  "material",
  "weight",
  "length",
  "width",
  "height",
  "hs_code",
  "origin_country",
  "discountable",
  "images.id",
  "images.url",
  "options.id",
  "options.title",
  "options.values.value",
  "variants.id",
  "variants.title",
  "variants.sku",
  "variants.barcode",
  "variants.manage_inventory",
  "variants.allow_backorder",
  "variants.options.value",
  "variants.options.option.title",
  "variants.price_set.prices.amount",
  "variants.price_set.prices.currency_code",
  "categories.id",
  "categories.name",
]

type PriceRow = { amount?: number | null; currency_code?: string | null }
type VariantRow = {
  id?: string
  title?: string | null
  sku?: string | null
  barcode?: string | null
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  options?: Array<{ value?: string | null; option?: { title?: string | null } | null }> | null
  price_set?: { prices?: PriceRow[] | null } | null
  prices?: PriceRow[] | null
}

type ProductRow = {
  id?: string
  title?: string | null
  subtitle?: string | null
  handle?: string | null
  description?: string | null
  status?: string | null
  thumbnail?: string | null
  material?: string | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  hs_code?: string | null
  origin_country?: string | null
  discountable?: boolean | null
  images?: Array<{ id?: string; url?: string | null }> | null
  options?: Array<{ id?: string; title?: string | null; values?: Array<{ value?: string | null }> | null }> | null
  variants?: VariantRow[] | null
  categories?: Array<{ id?: string; name?: string | null }> | null
}

function pricesOf(variant: VariantRow) {
  const rows = variant.price_set?.prices || variant.prices || []
  return rows
    .filter((price) => price.amount != null && price.currency_code)
    .map((price) => ({
      amount: price.amount as number,
      currency_code: String(price.currency_code),
    }))
}

export function presentVendorProduct(product: ProductRow) {
  return {
    id: product.id,
    title: product.title,
    subtitle: product.subtitle,
    handle: product.handle,
    description: product.description,
    status: product.status,
    thumbnail: product.thumbnail,
    material: product.material,
    weight: product.weight,
    length: product.length,
    width: product.width,
    height: product.height,
    hs_code: product.hs_code,
    origin_country: product.origin_country,
    discountable: product.discountable,
    images: (product.images || [])
      .filter((image) => image.url)
      .map((image) => ({ id: image.id, url: image.url })),
    options: (product.options || []).map((option) => ({
      id: option.id,
      title: option.title,
      values: (option.values || []).map((value) => value.value).filter(Boolean),
    })),
    variants: (product.variants || []).map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku,
      barcode: variant.barcode,
      manage_inventory: variant.manage_inventory,
      allow_backorder: variant.allow_backorder,
      options: (variant.options || []).map((option) => ({
        title: option.option?.title || "",
        value: option.value || "",
      })),
      prices: pricesOf(variant),
    })),
    categories: (product.categories || [])
      .filter((category) => category.id)
      .map((category) => ({ id: category.id, name: category.name })),
  }
}
