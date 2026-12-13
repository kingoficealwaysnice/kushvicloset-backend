import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createCustomerAccountWorkflow,
  createUserAccountWorkflow,
  setAuthAppMetadataWorkflow,
} from "@medusajs/medusa/core-flows"
import { MARKETPLACE_MODULE } from "../modules/marketplace"
import MarketplaceModuleService from "../modules/marketplace/service"

/**
 * Local development logins only. Do not reuse these passwords on a shared or public server.
 * Emails and passwords stay the same on every fresh database. Record ids are printed by the seed.
 */
export const LOCAL_PASSWORDS = {
  admin: "KushviAdmin2026",
  customer: "KushviCustomer2026",
  seller: "KushviSeller2026",
} as const

export const LOCAL_ADMIN = {
  portal: "Medusa Admin",
  email: "admin@kushvi.test",
  password: LOCAL_PASSWORDS.admin,
  url: "http://localhost:9000/app",
}

export const LOCAL_CUSTOMER = {
  portal: "Customer storefront",
  email: "customer@kushvi.test",
  password: LOCAL_PASSWORDS.customer,
  url: "http://localhost:3000/login",
}

export const LOCAL_SELLERS = [
  {
    portal: "Seller portal",
    email: "gilded@kushvi.test",
    password: LOCAL_PASSWORDS.seller,
    url: "http://localhost:3001/login",
    handle: "gilded-weaves",
    name: "Gilded Weaves India",
    city: "Bengaluru",
    description: "Satin, silk, and occasion wear.",
    firstName: "Gilded",
  },
  {
    portal: "Seller portal",
    email: "pastel@kushvi.test",
    password: LOCAL_PASSWORDS.seller,
    url: "http://localhost:3001/login",
    handle: "pastel-couture",
    name: "Pastel Couture Labs",
    city: "Delhi",
    description: "Linen sets and pastel daywear.",
    firstName: "Pastel",
  },
  {
    portal: "Seller portal",
    email: "ivory@kushvi.test",
    password: LOCAL_PASSWORDS.seller,
    url: "http://localhost:3001/login",
    handle: "ivory-loom",
    name: "Ivory Loom Studio",
    city: "Mumbai",
    description: "Ethnic sets and accessories.",
    firstName: "Ivory",
  },
] as const

export type SeededLogin = {
  portal: string
  email: string
  id: string
  created: boolean
}

type AuthService = {
  register(
    provider: string,
    data: { body: { email: string; password: string } }
  ): Promise<{ success: boolean; error?: string; authIdentity?: { id: string } }>
  updateProvider(
    provider: string,
    data: { entity_id: string; password: string }
  ): Promise<{ success: boolean; error?: string }>
}

async function setLocalPassword(auth: AuthService, email: string, password: string) {
  const result = await auth.updateProvider("emailpass", {
    entity_id: email,
    password,
  })
  if (!result.success) {
    throw new Error(result.error || `Could not set the local password for ${email}`)
  }
}

async function registerPassword(auth: AuthService, email: string, password: string) {
  const result = await auth.register("emailpass", {
    body: { email, password },
  })
  if (!result.success || !result.authIdentity) {
    throw new Error(result.error || `Could not register ${email}`)
  }
  return result.authIdentity
}

export default async function seedLocalAccounts({ container }: ExecArgs): Promise<SeededLogin[]> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Local seed accounts must not be created in production.")
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const auth = container.resolve(Modules.AUTH) as AuthService
  const userModule = container.resolve(Modules.USER)
  const customerModule = container.resolve(Modules.CUSTOMER)
  const marketplace: MarketplaceModuleService = container.resolve(MARKETPLACE_MODULE)
  const accounts: SeededLogin[] = []

  logger.info("Seeding local portal logins...")

  const [existingUser] = await userModule.listUsers({ email: LOCAL_ADMIN.email })
  if (existingUser) {
    accounts.push({
      portal: LOCAL_ADMIN.portal,
      email: LOCAL_ADMIN.email,
      id: existingUser.id,
      created: false,
    })
  } else {
    const identity = await registerPassword(auth, LOCAL_ADMIN.email, LOCAL_ADMIN.password)
    const { result } = await createUserAccountWorkflow(container).run({
      input: {
        authIdentityId: identity.id,
        userData: {
          email: LOCAL_ADMIN.email,
          first_name: "Platform",
          last_name: "Admin",
        },
      },
    })
    accounts.push({
      portal: LOCAL_ADMIN.portal,
      email: LOCAL_ADMIN.email,
      id: result.id,
      created: true,
    })
  }

  const [existingCustomer] = await customerModule.listCustomers({ email: LOCAL_CUSTOMER.email })
  if (existingCustomer) {
    accounts.push({
      portal: LOCAL_CUSTOMER.portal,
      email: LOCAL_CUSTOMER.email,
      id: existingCustomer.id,
      created: false,
    })
  } else {
    const identity = await registerPassword(auth, LOCAL_CUSTOMER.email, LOCAL_CUSTOMER.password)
    const { result } = await createCustomerAccountWorkflow(container).run({
      input: {
        authIdentityId: identity.id,
        customerData: {
          email: LOCAL_CUSTOMER.email,
          first_name: "Store",
          last_name: "Customer",
        },
      },
    })
    accounts.push({
      portal: LOCAL_CUSTOMER.portal,
      email: LOCAL_CUSTOMER.email,
      id: result.id,
      created: true,
    })
  }

  for (const seller of LOCAL_SELLERS) {
    const [existingAdmin] = await marketplace.listVendorAdmins({ email: seller.email })
    if (existingAdmin) {
      accounts.push({
        portal: seller.portal,
        email: seller.email,
        id: existingAdmin.id,
        created: false,
      })
      continue
    }

    const [existingVendor] = await marketplace.listVendors({ handle: seller.handle })
    const vendor =
      existingVendor ||
      (await marketplace.createVendors({
        handle: seller.handle,
        name: seller.name,
        city: seller.city,
        description: seller.description,
        status: "approved",
      }))

    const identity = await registerPassword(auth, seller.email, seller.password)
    const createdAdmin = await marketplace.createVendorAdmins({
      email: seller.email,
      first_name: seller.firstName,
      last_name: "Seller",
      vendor_id: vendor.id,
    })
    const vendorAdmin = Array.isArray(createdAdmin) ? createdAdmin[0] : createdAdmin

    await setAuthAppMetadataWorkflow(container).run({
      input: {
        authIdentityId: identity.id,
        actorType: "vendor",
        value: vendorAdmin.id,
      },
    })

    accounts.push({
      portal: `${seller.name}`,
      email: seller.email,
      id: vendorAdmin.id,
      created: true,
    })
  }

  await setLocalPassword(auth, LOCAL_ADMIN.email, LOCAL_ADMIN.password)
  await setLocalPassword(auth, LOCAL_CUSTOMER.email, LOCAL_CUSTOMER.password)
  for (const seller of LOCAL_SELLERS) {
    await setLocalPassword(auth, seller.email, seller.password)
  }

  for (const account of accounts) {
    logger.info(
      `Local login ${account.portal} email=${account.email} id=${account.id} created=${account.created}`
    )
  }
  logger.info("Finished seeding local portal logins.")
  return accounts
}
