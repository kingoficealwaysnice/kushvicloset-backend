import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendCustomerWelcomeEmail } from "../lib/transactional-email"

type CustomerCreatedEvent = {
  data: { id?: string }
}

export default async function customerCreated({
  event,
  container,
}: {
  event: CustomerCreatedEvent
  container: MedusaContainer
}) {
  const customerId = event.data.id
  if (!customerId) return

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "customer",
    fields: ["id", "email", "first_name", "last_name"],
    filters: { id: customerId },
  })
  const customer = data?.[0]
  if (!customer?.email) return

  await sendCustomerWelcomeEmail(container, {
    email: customer.email,
    name: [customer.first_name, customer.last_name].filter(Boolean).join(" ").trim() || "Customer",
    customerId,
  })
}

export const config = {
  event: "customer.created",
}
