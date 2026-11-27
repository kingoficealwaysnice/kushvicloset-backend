import { model } from "@medusajs/framework/utils"

const CommissionRule = model.define("commission_rule", {
  id: model.id().primaryKey(),
  name: model.text(),
  rate_bps: model.number(),
  vendor_id: model.text().nullable(),
  is_active: model.boolean().default(true),
})

export default CommissionRule
