import { createHmac, timingSafeEqual } from "node:crypto"

export function hmacSha256Hex(secret: string, payload: string) {
  return createHmac("sha256", secret).update(payload).digest("hex")
}

export function signaturesMatch(expected: string, received: string) {
  if (!expected || !received) return false
  const left = Buffer.from(expected)
  const right = Buffer.from(received)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function headerValue(headers: Record<string, unknown> | undefined, name: string) {
  if (!headers) return ""
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue
    const picked = Array.isArray(value) ? value[0] : value
    return typeof picked === "string" ? picked : ""
  }
  return ""
}

export function rawBodyText(rawData: unknown) {
  if (typeof rawData === "string") return rawData
  if (Buffer.isBuffer(rawData)) return rawData.toString("utf8")
  return ""
}
