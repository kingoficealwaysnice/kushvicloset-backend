import { calculateCommission, toMoney } from "../calculate"

describe("calculateCommission", () => {
  it("keeps a 15 percent commission auditable in whole rupees", () => {
    expect(calculateCommission(1899, 1500)).toEqual({
      rateBps: 1500,
      grossAmount: 1899,
      commissionAmount: 285,
      netAmount: 1614,
    })
  })

  it("returns the full amount when the rate is zero", () => {
    expect(calculateCommission(1000, 0).netAmount).toBe(1000)
  })

  it("rejects rates outside 0 to 100 percent", () => {
    expect(() => calculateCommission(1000, 10001)).toThrow(/basis points/)
  })

  it("rejects negative gross amounts", () => {
    expect(() => calculateCommission(-1, 1500)).toThrow(/non-negative/)
  })
})

describe("toMoney", () => {
  it("reads Medusa numeric price objects", () => {
    expect(toMoney({ numeric: 2299 })).toBe(2299)
    expect(toMoney("999.4")).toBe(999)
  })
})
