import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { publicPaymentData, publicPaymentKeys, sameCharge, sessionNote, webhookAction } from "./checks.ts"
import { fromMinorUnits, toMinorUnits } from "./money.ts"
import { hmacSha256Hex, rawBodyText, signaturesMatch } from "./signature.ts"

describe("razorpay amounts", () => {
  it("converts rupees to paise", () => {
    assert.equal(toMinorUnits(1899, "inr"), 189900)
    assert.equal(toMinorUnits({ numeric: 42.01 }, "INR"), 4201)
    assert.equal(fromMinorUnits(4201, "INR"), 42.01)
  })

  it("rejects a zero charge", () => {
    assert.throws(() => toMinorUnits(0, "INR"), /greater than zero/)
  })
})

describe("razorpay signatures", () => {
  it("accepts the raw body and rejects a re-serialized copy", () => {
    const secret = "whsec_test"
    const raw = '{"event":"payment.captured","amount":189900}'
    const signature = hmacSha256Hex(secret, raw)
    assert.equal(signaturesMatch(hmacSha256Hex(secret, rawBodyText(raw)), signature), true)
    assert.equal(signaturesMatch(hmacSha256Hex(secret, JSON.stringify(JSON.parse(raw))), "not-the-signature"), false)
    assert.equal(signaturesMatch(signature, signature.slice(0, -1) + (signature.endsWith("a") ? "b" : "a")), false)
  })
})

describe("razorpay payment checks", () => {
  const order = { id: "order_1", amount: 189900, currency: "INR" }

  it("rejects a payment for a different order or amount", () => {
    assert.match(sameCharge(order, { id: "pay_1", order_id: "order_2", amount: 189900, currency: "INR" }), /belong/)
    assert.match(sameCharge(order, { id: "pay_1", order_id: "order_1", amount: 100, currency: "INR" }), /amount/)
    assert.equal(sameCharge(order, { id: "pay_1", order_id: "order_1", amount: 189900, currency: "INR" }), "")
  })

  it("maps webhook events and reads the session note", () => {
    assert.equal(webhookAction("payment.captured", "captured"), "captured")
    assert.equal(webhookAction("payment.authorized", "authorized"), "authorized")
    assert.equal(webhookAction("refund.processed", "processed"), "not_supported")
    assert.equal(sessionNote({ session_id: "payses_1" }), "payses_1")
    assert.equal(sessionNote([]), "")
  })

  it("returns only the public checkout fields", () => {
    const data = publicPaymentData({
      orderId: "order_1",
      amount: 189900,
      currency: "inr",
      keyId: "rzp_test_public",
      sessionId: "payses_1",
      paymentId: "pay_1",
      status: "captured",
    })
    assert.deepEqual(Object.keys(data).sort(), publicPaymentKeys().filter((key) => key in data).sort())
    assert.equal(JSON.stringify(data).includes("secret"), false)
  })
})
