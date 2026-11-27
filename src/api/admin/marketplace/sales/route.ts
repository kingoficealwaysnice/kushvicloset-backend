import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { recordStaticVendorSale } from "./record-static-sale"

const SaleSchema = z
  .object({
    parent_order_id: z.string().trim().min(3).max(80),
    email: z.string().trim().email().optional(),
    customer_id: z.string().trim().min(1).max(80).optional(),
    currency_code: z.string().trim().min(3).max(3).optional(),
    shipping_address: z
      .object({
        name: z.string().trim().max(120).optional(),
        phone: z.string().trim().max(20).optional(),
        line1: z.string().trim().max(200).optional(),
        line2: z.string().trim().max(200).nullable().optional(),
        city: z.string().trim().max(80).optional(),
        state: z.string().trim().max(80).optional(),
        pincode: z.string().trim().max(12).optional(),
      })
      .optional(),
    items: z
      .array(
        z.object({
          product_id: z.string().trim().min(1),
          title: z.string().trim().max(200).optional(),
          quantity: z.number().int().positive().max(20),
          unit_price: z.number().int().nonnegative(),
          size: z.string().trim().max(20).optional(),
          color: z.string().trim().max(40).optional(),
        })
      )
      .min(1)
      .max(30),
    payment_id: z.string().trim().min(6).max(80).optional(),
    razorpay_order_id: z.string().trim().min(6).max(80).optional(),
    shipping_fee: z.number().int().nonnegative().optional(),
  })
  .strict()

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const parsed = SaleSchema.safeParse(req.body)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Static sale payload is invalid")
  }

  const result = await recordStaticVendorSale(req.scope, {
    parent_order_id: parsed.data.parent_order_id,
    email: parsed.data.email,
    customer_id: parsed.data.customer_id,
    currency_code: parsed.data.currency_code,
    shipping_address: parsed.data.shipping_address,
    items: parsed.data.items,
    payment_id: parsed.data.payment_id,
    razorpay_order_id: parsed.data.razorpay_order_id,
    shipping_fee: parsed.data.shipping_fee,
  })

  res.status(result.replay ? 200 : 201).json(result)
}
