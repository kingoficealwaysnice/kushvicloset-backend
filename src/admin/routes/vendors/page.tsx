import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Users } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Table, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"

type Vendor = {
  id: string
  name: string
  handle: string
  status: string
  city?: string | null
  phone?: string | null
  products?: Array<{ id?: string }> | null
  admins?: Array<{ email?: string | null; first_name?: string | null; last_name?: string | null }> | null
}

const statusColor = (status: string): "green" | "orange" | "red" => {
  if (status === "approved") return "green"
  if (status === "pending") return "orange"
  return "red"
}

const VendorsPage = () => {
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [error, setError] = useState("")

  const load = async () => {
    const response = await fetch("/admin/marketplace/vendors", { credentials: "include" })
    if (!response.ok) {
      setError("Could not load vendors")
      return
    }
    const body = await response.json()
    setVendors(body.vendors || [])
    setError("")
  }

  useEffect(() => {
    load()
  }, [])

  const decide = async (id: string, action: "approve" | "reject") => {
    await fetch(`/admin/marketplace/vendors/${id}/${action}`, {
      method: "POST",
      credentials: "include",
    })
    await load()
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Vendors</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Every boutique on the marketplace. Approve a vendor before their products can be published.
          </Text>
        </div>
        <Badge size="small">{vendors.length}</Badge>
      </div>
      {error ? <Text className="px-6 py-4 text-ui-fg-error">{error}</Text> : null}
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Shop</Table.HeaderCell>
            <Table.HeaderCell>Handle</Table.HeaderCell>
            <Table.HeaderCell>Email</Table.HeaderCell>
            <Table.HeaderCell>City</Table.HeaderCell>
            <Table.HeaderCell>Phone</Table.HeaderCell>
            <Table.HeaderCell>Products</Table.HeaderCell>
            <Table.HeaderCell>Status</Table.HeaderCell>
            <Table.HeaderCell></Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {vendors.map((vendor) => {
            const admin = vendor.admins?.[0]
            return (
              <Table.Row key={vendor.id}>
                <Table.Cell>{vendor.name}</Table.Cell>
                <Table.Cell>{vendor.handle}</Table.Cell>
                <Table.Cell>{admin?.email || "—"}</Table.Cell>
                <Table.Cell>{vendor.city || "—"}</Table.Cell>
                <Table.Cell>{vendor.phone || "—"}</Table.Cell>
                <Table.Cell>{vendor.products?.length || 0}</Table.Cell>
                <Table.Cell>
                  <Badge color={statusColor(vendor.status)} size="small">
                    {vendor.status}
                  </Badge>
                </Table.Cell>
                <Table.Cell>
                  <div className="flex gap-2">
                    <Button size="small" variant="secondary" onClick={() => decide(vendor.id, "approve")}>
                      Approve
                    </Button>
                    <Button size="small" variant="danger" onClick={() => decide(vendor.id, "reject")}>
                      Reject
                    </Button>
                  </div>
                </Table.Cell>
              </Table.Row>
            )
          })}
        </Table.Body>
      </Table>
      {vendors.length === 0 && !error ? (
        <Text className="px-6 py-8 text-ui-fg-subtle">No vendors yet.</Text>
      ) : null}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Vendors",
  icon: Users,
})

export default VendorsPage
