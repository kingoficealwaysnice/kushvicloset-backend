import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import createVendorWorkflow, {
  CreateVendorWorkflowInput,
} from "../../workflows/marketplace/create-vendor"
import {
  sendAdminVendorApplicationEmail,
  sendVendorApplicationEmail,
} from "../../lib/transactional-email"

export const PostVendorCreateSchema = z.strictObject({
  name: z.string().trim().min(2).max(80),
  handle: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  logo: z.string().url().optional(),
  description: z.string().trim().max(500).optional(),
  gst_number: z.string().trim().max(20).optional(),
  phone: z.string().trim().max(20).optional(),
  city: z.string().trim().max(80).optional(),
  document_url: z.string().url().optional(),
  payout_destination: z.string().trim().max(120).optional(),
  admin: z.strictObject({
    email: z.string().email(),
    first_name: z.string().trim().max(80).optional(),
    last_name: z.string().trim().max(80).optional(),
  }),
})

type RequestBody = z.infer<typeof PostVendorCreateSchema>

function handleFromName(name: string) {
  const handle = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  if (!handle) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Shop name needs a public handle")
  }
  return handle
}

export const POST = async (
  req: AuthenticatedMedusaRequest<RequestBody>,
  res: MedusaResponse
) => {
  if (req.auth_context?.actor_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Request already authenticated as a vendor."
    )
  }

  const vendorData = req.validatedBody
  const { result } = await createVendorWorkflow(req.scope).run({
    input: {
      ...vendorData,
      handle: vendorData.handle || handleFromName(vendorData.name),
      authIdentityId: req.auth_context.auth_identity_id,
    } as CreateVendorWorkflowInput,
  })
  const emailNotifications = await Promise.all([
    sendVendorApplicationEmail(req.scope, {
      email: vendorData.admin.email,
      name: vendorData.name,
      vendorId: result.vendor.id,
    }),
    sendAdminVendorApplicationEmail(req.scope, {
      vendorId: result.vendor.id,
      vendorName: vendorData.name,
      sellerEmail: vendorData.admin.email,
    }),
  ])

  res.status(201).json({
    vendor: result.vendor,
    email_notifications: emailNotifications,
  })
}
