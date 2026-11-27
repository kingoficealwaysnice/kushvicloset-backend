import { model } from "@medusajs/framework/utils"

const Settlement = model.define("settlement", {
  id: model.id().primaryKey(),
  vendor_id: model.text(),
  amount: model.number(),
  currency_code: model.text(),
  status: model.enum(["pending", "processing", "paid", "failed"]).default("pending"),
  idempotency_key: model.text().unique(),
  note: model.text().nullable(),
})

export default Settlement
