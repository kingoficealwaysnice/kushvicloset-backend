import { model } from "@medusajs/framework/utils"

const LedgerEntry = model.define("seller_ledger_entry", {
  id: model.id().primaryKey(),
  vendor_id: model.text(),
  entry_type: model.enum([
    "sale",
    "commission",
    "refund",
    "adjustment",
    "payout",
  ]),
  amount: model.number(),
  currency_code: model.text(),
  reference_type: model.text(),
  reference_id: model.text(),
  idempotency_key: model.text().unique(),
  note: model.text().nullable(),
})

export default LedgerEntry
