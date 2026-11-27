import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  setAuthAppMetadataStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import createVendorAdminStep from "./steps/create-vendor-admin"
import createVendorStep from "./steps/create-vendor"

export type CreateVendorWorkflowInput = {
  name: string
  handle: string
  logo?: string | null
  description?: string | null
  gst_number?: string | null
  phone?: string | null
  city?: string | null
  document_url?: string | null
  payout_destination?: string | null
  admin: {
    email: string
    first_name?: string | null
    last_name?: string | null
  }
  authIdentityId: string
}

const createVendorWorkflow = createWorkflow(
  "create-vendor",
  function (input: CreateVendorWorkflowInput) {
    const vendor = createVendorStep({
      name: input.name,
      handle: input.handle,
      logo: input.logo,
      description: input.description,
      gst_number: input.gst_number,
      phone: input.phone,
      city: input.city,
      document_url: input.document_url,
      payout_destination: input.payout_destination,
    })

    const vendorAdminData = transform({ input, vendor }, (data) => {
      return {
        ...data.input.admin,
        vendor_id: data.vendor.id,
      }
    })

    const vendorAdmin = createVendorAdminStep(vendorAdminData)

    setAuthAppMetadataStep({
      authIdentityId: input.authIdentityId,
      actorType: "vendor",
      value: vendorAdmin.id,
    })

    // @ts-ignore
    const { data: vendorWithAdmin } = useQueryGraphStep({
      entity: "vendor",
      fields: [
        "id",
        "name",
        "handle",
        "logo",
        "description",
        "status",
        "city",
        "admins.*",
      ],
      filters: {
        id: vendor.id,
      },
    })

    return new WorkflowResponse({
      vendor: vendorWithAdmin[0],
    })
  }
)

export default createVendorWorkflow
