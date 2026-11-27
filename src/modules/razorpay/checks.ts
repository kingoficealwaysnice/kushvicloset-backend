export type RazorpayCharge = {
  id: string
  amount: number
  currency: string
  status?: string
  order_id?: string
  notes?: unknown
}

const PUBLIC_KEYS = ["id", "order_id", "payment_id", "amount", "currency", "key_id", "session_id", "status"] as const

export function sessionNote(notes: unknown) {
  if (!notes || Array.isArray(notes) || typeof notes !== "object") return ""
  const value = (notes as Record<string, unknown>).session_id
  return typeof value === "string" ? value : ""
}

export function sameCharge(order: RazorpayCharge, payment: RazorpayCharge) {
  if (payment.order_id !== order.id) return "Razorpay payment does not belong to this order."
  if (Number(payment.amount) !== Number(order.amount)) return "Razorpay payment amount does not match the order."
  if (String(payment.currency).toUpperCase() !== String(order.currency).toUpperCase()) {
    return "Razorpay payment currency does not match the order."
  }
  return ""
}

export function webhookAction(event: string, status: string) {
  if (event === "payment.captured" && status === "captured") return "captured"
  if (event === "payment.authorized" && (status === "authorized" || status === "captured")) {
    return status === "captured" ? "captured" : "authorized"
  }
  if (event === "payment.failed") return "failed"
  return "not_supported"
}

export function publicPaymentData(input: {
  orderId: string
  amount: number
  currency: string
  keyId: string
  sessionId: string
  paymentId?: string
  status?: string
}) {
  const data: Record<string, string | number> = {
    id: input.orderId,
    order_id: input.orderId,
    amount: input.amount,
    currency: input.currency.toUpperCase(),
    key_id: input.keyId,
    session_id: input.sessionId,
  }
  if (input.paymentId) data.payment_id = input.paymentId
  if (input.status) data.status = input.status
  return data
}

export function publicPaymentKeys() {
  return [...PUBLIC_KEYS]
}
