export type LeaderboardVendor = {
  id: string
  name: string
  handle: string
  status: string
}

export type LeaderboardEntry = {
  vendor_id: string
  gross_amount: number
  commission_amount: number
  net_amount: number
  status: string
}

export type LeaderboardRow = {
  rank: number
  vendor_id: string
  name: string
  handle: string
  status: string
  orders: number
  gross_amount: number
  commission_amount: number
  net_amount: number
}

export function rankVendors(
  vendors: LeaderboardVendor[],
  entries: LeaderboardEntry[]
): LeaderboardRow[] {
  const totals = new Map<string, { orders: number; gross: number; commission: number; net: number }>()
  for (const entry of entries) {
    if (entry.status === "reversed") continue
    const current = totals.get(entry.vendor_id) || { orders: 0, gross: 0, commission: 0, net: 0 }
    current.orders += 1
    current.gross += Number(entry.gross_amount) || 0
    current.commission += Number(entry.commission_amount) || 0
    current.net += Number(entry.net_amount) || 0
    totals.set(entry.vendor_id, current)
  }

  const sorted = vendors
    .map((vendor) => ({
      vendor,
      total: totals.get(vendor.id) || { orders: 0, gross: 0, commission: 0, net: 0 },
    }))
    .sort((left, right) => {
      if (right.total.commission !== left.total.commission) {
        return right.total.commission - left.total.commission
      }
      if (right.total.gross !== left.total.gross) return right.total.gross - left.total.gross
      return left.vendor.name.localeCompare(right.vendor.name)
    })

  let rank = 0
  let previous = ""
  return sorted.map((row, index) => {
    const key = `${row.total.commission}:${row.total.gross}`
    if (key !== previous) {
      rank = index + 1
      previous = key
    }
    return {
      rank,
      vendor_id: row.vendor.id,
      name: row.vendor.name,
      handle: row.vendor.handle,
      status: row.vendor.status,
      orders: row.total.orders,
      gross_amount: row.total.gross,
      commission_amount: row.total.commission,
      net_amount: row.total.net,
    }
  })
}
