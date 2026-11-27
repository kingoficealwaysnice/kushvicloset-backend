import Razorpay from "razorpay"
import {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  AbstractPaymentProvider,
  BigNumber,
  MedusaError,
  PaymentSessionStatus,
} from "@medusajs/framework/utils"
import { publicPaymentData, sameCharge, sessionNote, webhookAction, type RazorpayCharge } from "./checks"
import { fromMinorUnits, toMinorUnits } from "./money"
import { headerValue, hmacSha256Hex, rawBodyText, signaturesMatch } from "./signature"

type RazorpayOptions = {
  keyId: string
  keySecret: string
  webhookSecret?: string
}

type RazorpayClient = {
  orders: {
    create: (body: Record<string, unknown>) => Promise<RazorpayCharge>
    fetch: (id: string) => Promise<RazorpayCharge>
    fetchPayments: (id: string) => Promise<{ items?: RazorpayCharge[] } | RazorpayCharge[]>
  }
  payments: {
    fetch: (id: string) => Promise<RazorpayCharge>
    capture: (id: string, amount: number, currency: string) => Promise<RazorpayCharge>
    refund: (id: string, body: { amount: number }) => Promise<unknown>
  }
}

function failure(error: unknown): never {
  const nested = (error as { error?: { description?: string } })?.error?.description
  const message = nested || (error instanceof Error ? error.message : "Razorpay request failed.")
  throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message)
}

function paymentList(result: { items?: RazorpayCharge[] } | RazorpayCharge[]) {
  return Array.isArray(result) ? result : result.items || []
}

class RazorpayPaymentProviderService extends AbstractPaymentProvider<RazorpayOptions> {
  static identifier = "razorpay"
  protected client: RazorpayClient
  protected keyId: string
  protected keySecret: string
  protected webhookSecret: string

  static validateOptions(options: Record<string, unknown>) {
    if (typeof options.keyId !== "string" || !options.keyId.trim()) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay key id is required.")
    }
    if (typeof options.keySecret !== "string" || !options.keySecret.trim()) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay key secret is required.")
    }
    if (!options.keyId.startsWith("rzp_test_") && !options.keyId.startsWith("rzp_live_")) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay key id must start with rzp_test_ or rzp_live_.")
    }
  }

  constructor(container: Record<string, unknown>, options: RazorpayOptions) {
    super(container, options)
    this.keyId = options.keyId.trim()
    this.keySecret = options.keySecret.trim()
    this.webhookSecret = options.webhookSecret?.trim() || ""
    this.client = new Razorpay({ key_id: this.keyId, key_secret: this.keySecret }) as unknown as RazorpayClient
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const sessionId = String(input.data?.session_id || input.context?.idempotency_key || "")
    const amount = toMinorUnits(input.amount, input.currency_code)
    try {
      const order = await this.client.orders.create({
        amount,
        currency: input.currency_code.toUpperCase(),
        receipt: sessionId.slice(0, 40) || undefined,
        notes: sessionId ? { session_id: sessionId } : undefined,
      })
      return {
        id: order.id,
        status: PaymentSessionStatus.PENDING,
        data: publicPaymentData({
          orderId: order.id,
          amount: Number(order.amount),
          currency: order.currency,
          keyId: this.keyId,
          sessionId,
        }),
      }
    } catch (error) {
      failure(error)
    }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const currentMinor = Number(input.data?.amount)
    const nextMinor = toMinorUnits(input.amount, input.currency_code)
    if (input.data?.id && currentMinor === nextMinor) {
      return { data: input.data }
    }
    const created = await this.initiatePayment(input)
    return { data: created.data, status: PaymentSessionStatus.PENDING }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const orderId = String(input.data?.id || "")
    if (!orderId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay order id is missing.")
    }
    const claimedId = typeof input.data?.razorpay_payment_id === "string" ? input.data.razorpay_payment_id : ""
    const claimedSignature = typeof input.data?.razorpay_signature === "string" ? input.data.razorpay_signature : ""
    if (claimedId || claimedSignature) {
      const expected = hmacSha256Hex(this.keySecret, `${orderId}|${claimedId}`)
      if (!signaturesMatch(expected, claimedSignature)) {
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Razorpay payment signature is invalid.")
      }
    }
    let order: RazorpayCharge
    let payments: RazorpayCharge[]
    try {
      order = await this.client.orders.fetch(orderId)
      payments = paymentList(await this.client.orders.fetchPayments(orderId))
    } catch (error) {
      failure(error)
    }
    const payment = claimedId
      ? payments.find((item) => item.id === claimedId)
      : payments.find((item) => item.status === "captured" || item.status === "authorized")
    if (!payment) {
      return { status: PaymentSessionStatus.PENDING, data: this.sessionData(order, input) }
    }
    const mismatch = sameCharge(order, payment)
    if (mismatch) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, mismatch)
    let settled = payment
    if (settled.status === "authorized") {
      try {
        settled = await this.client.payments.capture(settled.id, Number(settled.amount), settled.currency)
      } catch (error) {
        failure(error)
      }
    }
    if (settled.status !== "captured") {
      return { status: PaymentSessionStatus.PENDING, data: this.sessionData(order, input, settled) }
    }
    return { status: PaymentSessionStatus.CAPTURED, data: this.sessionData(order, input, settled) }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const paymentId = String(input.data?.payment_id || "")
    if (!paymentId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay payment id is missing.")
    }
    try {
      const existing = await this.client.payments.fetch(paymentId)
      const payment = existing.status === "captured"
        ? existing
        : await this.client.payments.capture(paymentId, Number(existing.amount), existing.currency)
      return { data: { ...input.data, payment_id: payment.id, status: payment.status } }
    } catch (error) {
      failure(error)
    }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const paymentId = String(input.data?.payment_id || "")
    const currency = String(input.data?.currency || "INR")
    if (!paymentId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Razorpay payment id is missing.")
    }
    try {
      await this.client.payments.refund(paymentId, { amount: toMinorUnits(input.amount, currency) })
      return { data: input.data }
    } catch (error) {
      failure(error)
    }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: input.data }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const paymentId = String(input.data?.payment_id || "")
    if (!paymentId) return { data: input.data }
    try {
      const payment = await this.client.payments.fetch(paymentId)
      return { data: { ...input.data, status: payment.status, amount: payment.amount } }
    } catch (error) {
      failure(error)
    }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const paymentId = String(input.data?.payment_id || "")
    if (!paymentId) return { status: PaymentSessionStatus.PENDING }
    try {
      const payment = await this.client.payments.fetch(paymentId)
      if (payment.status === "captured") return { status: PaymentSessionStatus.CAPTURED, data: input.data }
      if (payment.status === "authorized") return { status: PaymentSessionStatus.AUTHORIZED, data: input.data }
      if (payment.status === "failed") return { status: PaymentSessionStatus.ERROR, data: input.data }
      return { status: PaymentSessionStatus.PENDING, data: input.data }
    } catch (error) {
      failure(error)
    }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = rawBodyText(payload.rawData)
    const signature = headerValue(payload.headers, "x-razorpay-signature")
    const expected = this.webhookSecret ? hmacSha256Hex(this.webhookSecret, body) : ""
    if (!this.webhookSecret || !body || !signaturesMatch(expected, signature)) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Razorpay webhook signature is invalid.")
    }
    const event = String((payload.data as { event?: string })?.event || "")
    const entity = (payload.data as { payload?: { payment?: { entity?: RazorpayCharge } } })?.payload?.payment?.entity
    const sessionId = sessionNote(entity?.notes)
    if (!entity?.id || !entity.order_id || !sessionId) {
      return { action: "not_supported", data: { session_id: "", amount: new BigNumber(0) } }
    }
    let live: RazorpayCharge
    try {
      live = await this.client.payments.fetch(entity.id)
    } catch (error) {
      failure(error)
    }
    if (sameCharge({ id: String(entity.order_id), amount: Number(entity.amount), currency: String(entity.currency || "") }, live)) {
      return {
        action: "failed",
        data: { session_id: sessionId, amount: new BigNumber(fromMinorUnits(Number(live.amount), live.currency)) },
      }
    }
    const action = webhookAction(event, String(live.status || ""))
    return {
      action,
      data: {
        session_id: sessionId,
        amount: new BigNumber(action === "not_supported" ? 0 : fromMinorUnits(Number(live.amount), live.currency)),
      },
    }
  }

  protected sessionData(order: RazorpayCharge, input: AuthorizePaymentInput, payment?: RazorpayCharge) {
    return publicPaymentData({
      orderId: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      keyId: this.keyId,
      sessionId: String(input.data?.session_id || input.context?.idempotency_key || ""),
      paymentId: payment?.id,
      status: payment?.status,
    })
  }
}

export default RazorpayPaymentProviderService
