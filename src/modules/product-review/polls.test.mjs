import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { reviewImages, storedPolls } from "./polls.ts"

describe("product review JSON fields", () => {
  it("reads legacy arrays and wrapped JSON values", () => {
    const image = "https://res.cloudinary.com/demo/image/upload/review.jpg"
    const poll = { key: "fit", label: "Fit", score: 4 }

    assert.deepEqual(reviewImages([image]), [image])
    assert.deepEqual(reviewImages({ items: [image] }), [image])
    assert.deepEqual(storedPolls([poll]), [poll])
    assert.deepEqual(storedPolls({ items: [poll] }), [poll])
  })
})
