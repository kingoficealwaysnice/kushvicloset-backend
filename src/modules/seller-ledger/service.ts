import { MedusaService } from "@medusajs/framework/utils"
import LedgerEntry from "./models/ledger-entry"

class SellerLedgerModuleService extends MedusaService({
  LedgerEntry,
}) {
  async balanceFor(vendorId: string) {
    const [entries, count] = await this.listAndCountLedgerEntries(
      { vendor_id: vendorId },
      { take: 1000 }
    )
    if (count > entries.length) {
      throw new Error("Seller ledger is larger than the balance query can total")
    }
    return entries.reduce((sum, entry) => sum + entry.amount, 0)
  }
}

export default SellerLedgerModuleService
