import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { rankVendors } from "./leaderboard.ts"

describe("vendor benefit leaderboard", () => {
  it("ranks boutiques by platform commission and ignores reversed sales", () => {
    const rows = rankVendors(
      [
        { id: "ven_a", name: "Ivory Loom Studio", handle: "ivory-loom", status: "approved" },
        { id: "ven_b", name: "Gilded Weaves India", handle: "gilded-weaves", status: "approved" },
        { id: "ven_c", name: "Pastel Couture Labs", handle: "pastel-couture", status: "approved" },
      ],
      [
        { vendor_id: "ven_a", gross_amount: 1000, commission_amount: 150, net_amount: 850, status: "available" },
        { vendor_id: "ven_b", gross_amount: 2000, commission_amount: 300, net_amount: 1700, status: "pending" },
        { vendor_id: "ven_b", gross_amount: 5000, commission_amount: 750, net_amount: 4250, status: "reversed" },
        { vendor_id: "ven_c", gross_amount: 4000, commission_amount: 600, net_amount: 3400, status: "available" },
      ]
    )

    assert.deepEqual(
      rows.map((row) => [row.rank, row.handle, row.commission_amount, row.orders]),
      [
        [1, "pastel-couture", 600, 1],
        [2, "gilded-weaves", 300, 1],
        [3, "ivory-loom", 150, 1],
      ]
    )
  })

  it("keeps a boutique with no sales at the bottom", () => {
    const rows = rankVendors(
      [
        { id: "ven_b", name: "B", handle: "b", status: "approved" },
        { id: "ven_a", name: "A", handle: "a", status: "pending" },
      ],
      []
    )
    assert.deepEqual(
      rows.map((row) => row.handle),
      ["a", "b"]
    )
    assert.equal(rows[0].commission_amount, 0)
  })
})
