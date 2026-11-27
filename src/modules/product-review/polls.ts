export type ReviewPoll = {
  key: string
  label: string
}

const POLLS: Record<string, ReviewPoll[]> = {
  dresses: [
    { key: "fit", label: "Fit" },
    { key: "fabric", label: "Fabric" },
    { key: "length", label: "Length" },
  ],
  tops: [
    { key: "fit", label: "Fit" },
    { key: "fabric", label: "Fabric" },
    { key: "comfort", label: "Comfort" },
  ],
  "co-ords": [
    { key: "fit", label: "Fit" },
    { key: "fabric", label: "Fabric" },
    { key: "set", label: "Set match" },
  ],
  bottoms: [
    { key: "fit", label: "Fit" },
    { key: "fabric", label: "Fabric" },
    { key: "length", label: "Length" },
  ],
  ethnic: [
    { key: "fit", label: "Fit" },
    { key: "fabric", label: "Fabric" },
    { key: "work", label: "Embroidery" },
  ],
  accessories: [
    { key: "quality", label: "Quality" },
    { key: "finish", label: "Finish" },
    { key: "match", label: "As described" },
  ],
}

const GENERAL: ReviewPoll[] = [
  { key: "quality", label: "Quality" },
  { key: "value", label: "Value" },
  { key: "match", label: "As described" },
]

export function pollsForHandle(handle?: string | null) {
  const key = (handle || "").trim().toLowerCase()
  return POLLS[key] || GENERAL
}

export type StoredPoll = ReviewPoll & { score: number }

export function reviewImages(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string" && item.startsWith("https://res.cloudinary.com/")).slice(0, 3)
}

export function storedPolls(value: unknown): StoredPoll[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as { key?: unknown; label?: unknown; score?: unknown }
    const score = Number(row.score)
    if (typeof row.key !== "string" || typeof row.label !== "string" || !Number.isInteger(score) || score < 1 || score > 5) {
      return []
    }
    return [{ key: row.key, label: row.label, score }]
  })
}

export function normalizePollAnswers(handle: string | null | undefined, answers: Record<string, number>) {
  const expected = pollsForHandle(handle)
  const missing = expected.filter((poll) => !Number.isInteger(answers[poll.key]))
  if (missing.length) {
    return { error: `Rate ${missing.map((poll) => poll.label).join(", ")} from 1 to 5 stars.` }
  }
  return {
    polls: expected.map((poll) => ({ ...poll, score: answers[poll.key] })),
  }
}
