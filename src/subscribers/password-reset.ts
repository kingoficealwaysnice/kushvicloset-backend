import type { MedusaContainer } from "@medusajs/framework/types"
import { sendPasswordResetEmail } from "../lib/transactional-email"

type PasswordResetEvent = {
  data: {
    actor_type?: string
    entity_id?: string
    token?: string
  }
}

export default async function passwordReset({
  event,
  container,
}: {
  event: PasswordResetEvent
  container: MedusaContainer
}) {
  const { actor_type: actorType, entity_id: email, token } = event.data
  if (actorType !== "customer" || !email || !token) return

  await sendPasswordResetEmail(container, { email, token })
}

export const config = {
  event: "auth.password_reset",
}
