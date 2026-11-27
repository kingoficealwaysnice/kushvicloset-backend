const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
])
const THREE_DECIMAL = new Set(["BHD", "IQD", "JOD", "KWD", "OMR", "TND"])

export function minorUnitFactor(currency: string) {
  const code = currency.toUpperCase()
  if (ZERO_DECIMAL.has(code)) return 1
  if (THREE_DECIMAL.has(code)) return 1000
  return 100
}

export function readMajorAmount(amount: unknown): number {
  if (typeof amount === "number") return amount
  if (typeof amount === "string" && amount.trim()) return Number(amount)
  if (amount && typeof amount === "object") {
    const record = amount as { numeric?: unknown; value?: unknown }
    if (record.numeric != null) return Number(record.numeric)
    if (record.value != null) return Number(record.value)
  }
  return Number.NaN
}

export function toMinorUnits(amount: unknown, currency: string) {
  const major = readMajorAmount(amount)
  if (!Number.isFinite(major) || major <= 0) {
    throw new Error("Payment amount must be greater than zero.")
  }
  const minor = Math.round(major * minorUnitFactor(currency))
  if (!Number.isSafeInteger(minor) || minor <= 0) {
    throw new Error("Payment amount is not a valid charge.")
  }
  return minor
}

export function fromMinorUnits(amount: number, currency: string) {
  return amount / minorUnitFactor(currency)
}
