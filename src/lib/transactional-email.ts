import type { INotificationModuleService, Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

type EmailScope = MedusaContainer

type EmailInput = {
  to: string
  template: string
  subject: string
  text: string
  html: string
  idempotencyKey: string
  resourceId?: string
  resourceType?: string
  receiverId?: string
}

export type EmailAttempt = "sent" | "not_configured" | "failed"

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }
    return entities[character]
  })
}

function content(title: string, lines: string[]) {
  const safeLines = lines.map(escapeHtml)
  return {
    subject: title,
    text: [title, ...lines, "Kushvi Closet"].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#24211f"><h2>${escapeHtml(title)}</h2>${safeLines
      .map((line) => `<p>${line}</p>`)
      .join("")}<p>Kushvi Closet</p></div>`,
  }
}

function adminRecipients(scope: EmailScope) {
  const logger = scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const configured = process.env.ADMIN_NOTIFICATION_EMAIL?.split(",").map((email) => email.trim()) || []
  const recipients = [...new Set(configured.filter(Boolean))]
  if (!recipients.length) {
    logger.warn("Admin email alerts were not sent: ADMIN_NOTIFICATION_EMAIL is not configured")
    return []
  }

  const valid = recipients.filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  if (valid.length !== recipients.length) {
    logger.error("ADMIN_NOTIFICATION_EMAIL contains an invalid address; invalid recipients were skipped")
  }
  return valid
}

export async function attemptTransactionalEmail(
  scope: EmailScope,
  input: EmailInput
): Promise<EmailAttempt> {
  const logger = scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  if (!process.env.RESEND_API_KEY?.trim() || !process.env.RESEND_FROM_EMAIL?.trim()) {
    logger.warn(`Email '${input.template}' was not sent: Resend is not configured`)
    return "not_configured"
  }

  try {
    const notification = scope.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    await notification.createNotifications({
      to: input.to,
      channel: "email",
      template: input.template,
      content: { subject: input.subject, text: input.text, html: input.html },
      trigger_type: input.template,
      resource_id: input.resourceId,
      resource_type: input.resourceType,
      receiver_id: input.receiverId,
      idempotency_key: input.idempotencyKey,
      provider_data: { idempotency_key: input.idempotencyKey },
    })
    return "sent"
  } catch (error) {
    logger.error(
      `Email '${input.template}' to ${input.to} failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`
    )
    return "failed"
  }
}

export async function sendCustomerWelcomeEmail(
  scope: EmailScope,
  input: { email: string; name: string; customerId: string }
) {
  const message = content("Welcome to Kushvi Closet", [`Hello ${input.name},`, "Your customer account is ready."])
  return attemptTransactionalEmail(scope, {
    to: input.email,
    ...message,
    template: "customer-welcome",
    idempotencyKey: `customer-welcome:${input.customerId}`,
    resourceId: input.customerId,
    resourceType: "customer",
    receiverId: input.customerId,
  })
}

export async function sendPasswordResetEmail(
  scope: EmailScope,
  input: { email: string; token: string }
) {
  const storefrontUrl = process.env.STOREFRONT_URL || "http://localhost:3000"
  const resetUrl = new URL("/reset-password", storefrontUrl)
  resetUrl.searchParams.set("token", input.token)
  const message = content("Reset your Kushvi Closet password", [
    "We received a request to reset the password for your account.",
    "Use the password reset link within 15 minutes.",
    "If you did not request this, you can ignore this email.",
  ])
  message.text = message.text.replace(
    "Use the password reset link within 15 minutes.",
    `Use this single-use link within 15 minutes: ${resetUrl.toString()}`
  )
  message.html = message.html.replace(
    "<p>Use the password reset link within 15 minutes.</p>",
    `<p><a href="${escapeHtml(resetUrl.toString())}">Reset password</a> (link expires in 15 minutes)</p>`
  )
  return attemptTransactionalEmail(scope, {
    to: input.email,
    ...message,
    template: "customer-password-reset",
    idempotencyKey: `password-reset:${input.token}`,
    resourceType: "customer",
  })
}

export async function sendVendorApplicationEmail(
  scope: EmailScope,
  input: { email: string; name: string; vendorId: string }
) {
  const message = content("Your Kushvi Closet seller application", [
    `Hello ${input.name},`,
    "We received your boutique application. We will email you when its status changes.",
  ])
  return attemptTransactionalEmail(scope, {
    to: input.email,
    ...message,
    template: "vendor-application",
    idempotencyKey: `vendor-application:${input.vendorId}`,
    resourceId: input.vendorId,
    resourceType: "vendor",
  })
}

export async function sendVendorStatusEmail(
  scope: EmailScope,
  input: { email: string; name: string; vendorId: string; status: string }
) {
  const message = content("Your Kushvi Closet seller account update", [
    `Hello ${input.name},`,
    `Your boutique application status is now: ${input.status}.`,
  ])
  return attemptTransactionalEmail(scope, {
    to: input.email,
    ...message,
    template: "vendor-status",
    idempotencyKey: `vendor-status:${input.vendorId}:${input.status}`,
    resourceId: input.vendorId,
    resourceType: "vendor",
  })
}

export async function sendCustomerRefundEmail(
  scope: EmailScope,
  input: { email: string; orderId: string; amount: number; refundId?: string | null }
) {
  const amount = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(input.amount)
  const message = content("Your Kushvi Closet refund is being processed", [
    `Order: ${input.orderId}`,
    `Refund amount: ${amount}`,
    input.refundId ? `Refund reference: ${input.refundId}` : "Your payment provider will process the refund.",
  ])
  return attemptTransactionalEmail(scope, {
    to: input.email,
    ...message,
    template: "customer-refund-update",
    idempotencyKey: `customer-refund:${input.refundId || input.orderId}:${input.amount}`,
    resourceId: input.orderId,
    resourceType: "order",
  })
}

export async function sendPaidOrderEmails(
  scope: EmailScope,
  input: {
    orderId: string
    customerEmail?: string | null
    vendors: Array<{ id: string; name: string; emails: string[]; grossAmount: number }>
  }
) {
  const formatINR = (amount: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
  const results: EmailAttempt[] = []

  if (input.customerEmail) {
    const message = content("Your Kushvi Closet order is confirmed", [
      `Order: ${input.orderId}`,
      "Your payment was confirmed.",
      "We will send another update when your order status changes.",
    ])
    results.push(
      await attemptTransactionalEmail(scope, {
        to: input.customerEmail,
        ...message,
        template: "customer-order-confirmation",
        idempotencyKey: `customer-order:${input.orderId}`,
        resourceId: input.orderId,
        resourceType: "order",
      })
    )
  }

  for (const vendor of input.vendors) {
    for (const email of vendor.emails) {
      const message = content("You have a new Kushvi Closet order", [
        `Boutique: ${vendor.name}`,
        `Order: ${input.orderId}`,
        `Your gross sales: ${formatINR(vendor.grossAmount)}`,
      ])
      results.push(
        await attemptTransactionalEmail(scope, {
          to: email,
          ...message,
          template: "vendor-order-notification",
          idempotencyKey: `vendor-order:${input.orderId}:${vendor.id}:${email}`,
          resourceId: input.orderId,
          resourceType: "order",
        })
      )
    }
  }

  for (const adminEmail of adminRecipients(scope)) {
    const message = content("Kushvi Closet received a paid order", [
      `Order: ${input.orderId}`,
      `Customer: ${input.customerEmail || "Email unavailable"}`,
    ])
    results.push(
      await attemptTransactionalEmail(scope, {
        to: adminEmail,
        ...message,
        template: "admin-order-alert",
        idempotencyKey: `admin-order:${input.orderId}:${adminEmail}`,
        resourceId: input.orderId,
        resourceType: "order",
      })
    )
  }

  return results
}

export async function sendAdminVendorApplicationEmail(
  scope: EmailScope,
  input: { vendorId: string; vendorName: string; sellerEmail: string }
) {
  const recipients = adminRecipients(scope)
  return Promise.all(
    recipients.map((adminEmail) => {
      const message = content("A new Kushvi Closet seller application needs review", [
        `Boutique: ${input.vendorName}`,
        `Seller email: ${input.sellerEmail}`,
      ])
      return attemptTransactionalEmail(scope, {
        to: adminEmail,
        ...message,
        template: "admin-vendor-application-alert",
        idempotencyKey: `admin-vendor-application:${input.vendorId}:${adminEmail}`,
        resourceId: input.vendorId,
        resourceType: "vendor",
      })
    })
  )
}
