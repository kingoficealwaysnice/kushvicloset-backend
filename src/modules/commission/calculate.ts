export type CommissionBreakdown = {
  rateBps: number
  grossAmount: number
  commissionAmount: number
  netAmount: number
}

export function calculateCommission(
  grossAmount: number,
  rateBps: number
): CommissionBreakdown {
  if (!Number.isInteger(grossAmount) || grossAmount < 0) {
    throw new Error("Gross amount must be a non-negative integer")
  }
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
    throw new Error("Commission rate must be an integer from 0 to 10000 basis points")
  }

  const commissionAmount = Math.round((grossAmount * rateBps) / 10000)
  return {
    rateBps,
    grossAmount,
    commissionAmount,
    netAmount: grossAmount - commissionAmount,
  }
}

export function toMoney(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value)
  }
  if (value && typeof value === "object") {
    const record = value as { numeric?: unknown; value?: unknown }
    if (record.numeric != null) return toMoney(record.numeric)
    if (record.value != null) return toMoney(record.value)
  }
  const parsed = Number(value ?? 0)
  if (!Number.isFinite(parsed)) return 0
  return Math.round(parsed)
}
