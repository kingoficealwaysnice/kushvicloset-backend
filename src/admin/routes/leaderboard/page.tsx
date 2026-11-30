import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ChartBar } from "@medusajs/icons"
import { Badge, Container, Heading, Table, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"

type Row = {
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

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

const LeaderboardPage = () => {
  const [rows, setRows] = useState<Row[]>([])
  const [leader, setLeader] = useState<Row | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    fetch("/admin/marketplace/leaderboard", { credentials: "include" })
      .then(async (response) => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || "Could not load the leaderboard")
        setRows(body.rows || [])
        setLeader(body.leader || null)
      })
      .catch((reason: Error) => setError(reason.message))
  }, [])

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Vendor benefit</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Benefit is the commission this marketplace keeps from each boutique. The first boutique with a commission is the one earning you the most.
        </Text>
        {leader ? (
          <Text className="mt-3">
            {leader.name} is giving you the most benefit: {rupees(leader.commission_amount)} from {leader.orders} sale
            {leader.orders === 1 ? "" : "s"}.
          </Text>
        ) : (
          <Text className="mt-3 text-ui-fg-subtle">No recorded sales yet, so every boutique is tied at zero.</Text>
        )}
      </div>
      {error ? <Text className="px-6 py-4 text-ui-fg-error">{error}</Text> : null}
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Rank</Table.HeaderCell>
            <Table.HeaderCell>Boutique</Table.HeaderCell>
            <Table.HeaderCell>Orders</Table.HeaderCell>
            <Table.HeaderCell>Gross</Table.HeaderCell>
            <Table.HeaderCell>Your benefit</Table.HeaderCell>
            <Table.HeaderCell>Seller keeps</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.vendor_id}>
              <Table.Cell>{row.rank}</Table.Cell>
              <Table.Cell>
                {row.name}{" "}
                {leader?.vendor_id === row.vendor_id ? <Badge size="small">Most benefit</Badge> : null}
              </Table.Cell>
              <Table.Cell>{row.orders}</Table.Cell>
              <Table.Cell>{rupees(row.gross_amount)}</Table.Cell>
              <Table.Cell>{rupees(row.commission_amount)}</Table.Cell>
              <Table.Cell>{rupees(row.net_amount)}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Benefit",
  icon: ChartBar,
})

export default LeaderboardPage
