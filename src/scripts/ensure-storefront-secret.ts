import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createApiKeysWorkflow } from "@medusajs/medusa/core-flows"
import fs from "fs"

const ENV_PATH = "e:/multivender_project/storefront/.env.local"

export default async function ensureStorefrontSecret({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const current = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf8") : ""
  const existing = current.match(/^MEDUSA_SECRET_API_KEY=(.*)$/m)?.[1]?.trim() || ""
  if (existing && !/your[_-]|placeholder/i.test(existing)) {
    logger.info("Storefront already has a Medusa secret key.")
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: users } = await query.graph({
    entity: "user",
    fields: ["id"],
    filters: { email: "admin@kushvi.test" },
  })
  const createdBy = users?.[0]?.id
  if (!createdBy) {
    throw new Error("Admin user was not found")
  }

  const { result } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        {
          type: "secret",
          title: "Storefront sales",
          created_by: createdBy,
        },
      ],
    },
  })
  const token = Array.isArray(result) ? result[0]?.token : undefined
  if (!token || Array.isArray(token)) {
    throw new Error("Secret key was created without a token")
  }

  const next = /^MEDUSA_SECRET_API_KEY=.*$/m.test(current)
    ? current.replace(/^MEDUSA_SECRET_API_KEY=.*$/m, `MEDUSA_SECRET_API_KEY=${token}`)
    : `${current.trimEnd()}\nMEDUSA_SECRET_API_KEY=${token}\n`
  fs.writeFileSync(ENV_PATH, next)
  logger.info("Saved a Medusa secret key for the storefront.")
}
