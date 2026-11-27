import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_LEDGER_MODULE } from "../../../modules/seller-ledger"
import SellerLedgerModuleService from "../../../modules/seller-ledger/service"
import { SETTLEMENT_MODULE } from "../../../modules/settlement"
import SettlementModuleService from "../../../modules/settlement/service"
import { settlementDecision } from "../../../security/marketplace-policy"

type SettlementInput = {
  vendorId: string
  amount: number
  currencyCode: string
  idempotencyKey: string
  note?: string | null
}

const createSettlementStep = createStep(
  "create-settlement",
  async (input: SettlementInput, { container }) => {
    const ledger: SellerLedgerModuleService = container.resolve(SELLER_LEDGER_MODULE)
    const settlements: SettlementModuleService = container.resolve(SETTLEMENT_MODULE)
    const [existing] = await settlements.listSettlements({
      idempotency_key: input.idempotencyKey,
    })
    const balance = await ledger.balanceFor(input.vendorId)
    const decision = settlementDecision({
      balance,
      amount: input.amount,
      existing: existing || null,
    })
    if (decision.action === "replay") {
      return new StepResponse(decision.settlement)
    }
    if (decision.action === "reject") {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, decision.message)
    }

    const settlement = await settlements.createSettlements({
      vendor_id: input.vendorId,
      amount: input.amount,
      currency_code: input.currencyCode,
      status: "pending",
      idempotency_key: input.idempotencyKey,
      note: input.note || null,
    })

    await ledger.createLedgerEntries({
      vendor_id: input.vendorId,
      entry_type: "payout",
      amount: -input.amount,
      currency_code: input.currencyCode,
      reference_type: "settlement",
      reference_id: settlement.id,
      idempotency_key: `payout:${input.idempotencyKey}`,
      note: input.note || "Seller payout",
    })

    return new StepResponse(settlement)
  }
)

const createSettlementWorkflow = createWorkflow(
  "create-settlement",
  (input: SettlementInput) => {
    const settlement = createSettlementStep(input)
    return new WorkflowResponse({ settlement })
  }
)

export default createSettlementWorkflow
