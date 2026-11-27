import { model } from "@medusajs/framework/utils"

const CommissionEntry = model.define("commission_entry", {
  id: model.id().primaryKey(),
  parent_order_id: model.text(),
  vendor_order_id: model.text(),
  vendor_id: model.text(),
  currency_code: model.text(),
  gross_amount: model.number(),
  commission_amount: model.number(),
  net_amount: model.number(),
  rate_bps: model.number(),
  status: model.enum(["pending", "available", "reversed"]).default("pending"),
  idempotency_key: model.text().unique(),
})

export default CommissionEntry
