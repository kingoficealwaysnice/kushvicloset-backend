import { MedusaError, Modules } from "@medusajs/framework/utils"
import { CreateProductWorkflowInputDTO } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createProductsWorkflow,
  CreateProductsWorkflowInput,
  createRemoteLinkStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { MARKETPLACE_MODULE } from "../../../modules/marketplace"
import { canCreateProduct, vendorProductCreatePayload } from "../../../security/marketplace-policy"

type WorkflowInput = {
  vendor_admin_id: string
  product: CreateProductWorkflowInputDTO
}

const assertApprovedVendorStep = createStep(
  "assert-approved-vendor",
  async (vendorAdminId: string, { container }) => {
    const query = container.resolve("query")
    const { data } = await query.graph({
      entity: "vendor_admin",
      fields: ["vendor.id", "vendor.status", "vendor.name"],
      filters: { id: vendorAdminId },
    })
    const vendor = data[0]?.vendor
    if (!vendor) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Vendor account was not found")
    }
    if (!canCreateProduct(vendor.status)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Only approved boutiques can add products"
      )
    }
    return new StepResponse(vendor)
  }
)

const createVendorProductWorkflow = createWorkflow(
  "create-vendor-product",
  (input: WorkflowInput) => {
    const vendor = assertApprovedVendorStep(input.vendor_admin_id)

    const { data: stores } = useQueryGraphStep({
      entity: "store",
      fields: ["default_sales_channel_id"],
    })

    const productData = transform({ input, stores }, (data) => {
      const safeProduct = vendorProductCreatePayload(data.input.product)
      return {
        products: [
          {
            ...safeProduct,
            sales_channels: [
              {
                id: data.stores[0].default_sales_channel_id,
              },
            ],
          },
        ],
      }
    })

    const createdProducts = createProductsWorkflow.runAsStep({
      input: productData as CreateProductsWorkflowInput,
    })

    const linksToCreate = transform({ createdProducts, vendor }, (data) => {
      return data.createdProducts.map((product) => {
        return {
          [MARKETPLACE_MODULE]: {
            vendor_id: data.vendor.id,
          },
          [Modules.PRODUCT]: {
            product_id: product.id,
          },
        }
      })
    })

    createRemoteLinkStep(linksToCreate)

    const { data: products } = useQueryGraphStep({
      entity: "product",
      fields: ["*", "variants.*", "vendor.*"],
      filters: {
        id: createdProducts[0].id,
      },
    }).config({ name: "retrieve-products" })

    return new WorkflowResponse({
      product: products[0],
    })
  }
)

export default createVendorProductWorkflow
