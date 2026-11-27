import { model } from "@medusajs/framework/utils"
import VendorAdmin from "./vendor-admin"

const Vendor = model.define("vendor", {
  id: model.id().primaryKey(),
  handle: model.text().unique(),
  name: model.text(),
  logo: model.text().nullable(),
  description: model.text().nullable(),
  status: model
    .enum(["pending", "approved", "rejected", "suspended"])
    .default("pending"),
  gst_number: model.text().nullable(),
  phone: model.text().nullable(),
  city: model.text().nullable(),
  document_url: model.text().nullable(),
  payout_destination: model.text().nullable(),
  admins: model.hasMany(() => VendorAdmin, {
    mappedBy: "vendor",
  }),
})

export default Vendor
