import { MedusaService } from "@medusajs/framework/utils"
import Settlement from "./models/settlement"

class SettlementModuleService extends MedusaService({
  Settlement,
}) {}

export default SettlementModuleService
