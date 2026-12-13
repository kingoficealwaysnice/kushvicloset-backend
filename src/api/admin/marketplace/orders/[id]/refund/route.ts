import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateOrderWorkflow } from "@medusajs/medusa/core-flows"
import { z } from "@medusajs/framework/zod"
import Razorpay from "razorpay"
import { sendCustomerRefundEmail } from "../../../../../../lib/transactional-email"
import { SELLER_LEDGER_MODULE } from "../../../../../../modules/seller-ledger"
import SellerLedgerModuleService from "../../../../../../modules/seller-ledger/service"

const RefundSchema = z
  .object({
    amount: z.number().int().positive().optional(),
    idempotency_key: z.string().trim().min(3).max(80),
  })
  .strict()

function whole(value: unknown) {
  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : 0
}

function realRazorpayPayment(paymentId: string) {
  return /^pay_[A-Za-z0-9]+$/.test(paymentId) && !paymentId.includes("mock") && !paymentId.includes("static")
}

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const parsed = RefundSchema.safeParse(req.body)
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Refund payload is invalid")
  }

  const orderId = req.params.id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "metadata", "currency_code", "email"],
    filters: { id: orderId },
  })
  const order = data?.[0]
  const metadata = (order?.metadata || {}) as Record<string, unknown>
  const paymentId = typeof metadata.razorpay_payment_id === "string" ? metadata.razorpay_payment_id : ""
  const vendorId = typeof metadata.vendor_id === "string" ? metadata.vendor_id : ""
  if (!order || !paymentId || !vendorId) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This order has no refundable payment id")
  }

  const refundable = whole(metadata.refundable_amount)
  const already = whole(metadata.refunded_amount)
  const remaining = refundable - already
  const amount = parsed.data.amount ?? remaining
  if (amount <= 0 || amount > remaining) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Refund amount is outside the remaining paid amount")
  }

  const ledger: SellerLedgerModuleService = req.scope.resolve(SELLER_LEDGER_MODULE)
  const idempotencyKey = `refund:${orderId}:${parsed.data.idempotency_key}`
  const [existing] = await ledger.listLedgerEntries({ idempotency_key: idempotencyKey })
  if (existing) {
    res.json({ replay: true, payment_id: paymentId, amount })
    return
  }

  let razorpayRefundId: string | null = null
  if (realRazorpayPayment(paymentId)) {
    const keyId = process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_TEST
    const keySecret = process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_TEST_SECRET
    if (!keyId || !keySecret) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Razorpay keys are not configured")
    }
    const client = new Razorpay({ key_id: keyId, key_secret: keySecret })
    const refund = await client.payments.refund(paymentId, {
      amount: amount * 100,
      notes: { order_id: orderId, parent_order_id: String(metadata.parent_order_id || "") },
    })
    razorpayRefundId = refund.id
  } else {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This payment id is from the local test stand-in. Razorpay has no captured charge to refund."
    )
  }

  const gross = whole(metadata.gross_amount) || refundable
  const net = whole(metadata.net_amount)
  const sellerDebit = gross > 0 ? Math.round((net * Math.min(amount, gross)) / gross) : 0
  if (sellerDebit > 0) {
    await ledger.createLedgerEntries([
      {
        vendor_id: vendorId,
        entry_type: "refund",
        amount: -sellerDebit,
        currency_code: order.currency_code || "inr",
        reference_type: "razorpay_refund",
        reference_id: razorpayRefundId || paymentId,
        idempotency_key: idempotencyKey,
        note: `Refund ${amount} against ${paymentId}`,
      },
    ])
  }

  const { data: users } = await query.graph({
    entity: "user",
    fields: ["id"],
    filters: { email: "admin@kushvi.test" },
  })
  await updateOrderWorkflow(req.scope).run({
    input: {
      id: orderId,
      user_id: users?.[0]?.id,
      metadata: {
        ...metadata,
        refunded_amount: already + amount,
        razorpay_refund_id: razorpayRefundId,
      },
    },
  })
  if (typeof order.email === "string" && order.email) {
    await sendCustomerRefundEmail(req.scope, {
      email: order.email,
      orderId,
      amount,
      refundId: razorpayRefundId,
    })
  }

  res.status(201).json({
    replay: false,
    payment_id: paymentId,
    razorpay_refund_id: razorpayRefundId,
    amount,
    seller_debit: sellerDebit,
  })
}
