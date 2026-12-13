import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

const { default: ResendNotificationProviderService } = await import("./service.ts")
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("sends email content through Resend with the configured sender and idempotency key", async () => {
  let requestUrl = ""
  let requestInit
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input)
    requestInit = init
    return new Response(JSON.stringify({ id: "email_123" }), { status: 200 })
  }

  const provider = new ResendNotificationProviderService(
    { logger: { error() {} } },
    { apiKey: "test-key", from: "Kushvi <orders@example.com>" }
  )
  const result = await provider.send({
    to: "customer@example.com",
    channel: "email",
    template: "order-confirmation",
    content: {
      subject: "Order confirmed",
      text: "Thanks for your order",
      html: "<p>Thanks for your order</p>",
    },
    provider_data: { idempotency_key: "order:123" },
  })

  assert.equal(requestUrl, "https://api.resend.com/emails")
  assert.equal(result.id, "email_123")
  assert.equal(new Headers(requestInit.headers).get("Authorization"), "Bearer test-key")
  assert.equal(new Headers(requestInit.headers).get("Idempotency-Key"), "order:123")
  assert.deepEqual(JSON.parse(requestInit.body), {
    from: "Kushvi <orders@example.com>",
    to: ["customer@example.com"],
    subject: "Order confirmed",
    text: "Thanks for your order",
    html: "<p>Thanks for your order</p>",
  })
})

test("reports Resend HTTP failures without exposing the API key", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 403 })
  const provider = new ResendNotificationProviderService(
    { logger: { error() {} } },
    { apiKey: "test-key", from: "orders@example.com" }
  )

  await assert.rejects(
    provider.send({
      to: "customer@example.com",
      channel: "email",
      template: "order-confirmation",
      content: { subject: "Order confirmed", text: "Thanks" },
    }),
    /HTTP 403/
  )
})
