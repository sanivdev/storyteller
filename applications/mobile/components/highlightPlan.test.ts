import assert from "node:assert"
import { test } from "node:test"

import { isEditingActiveHighlight, planHighlightEdit } from "./highlightPlan"

const active = {
  id: "H" as never,
  start: 10,
  end: 20,
  color: "yellow" as never,
}
const others = [{ id: "H" as never, start: 10, end: 20 }]

test("same colour, untouched selection deletes", () => {
  const plan = planHighlightEdit({
    color: "yellow" as never,
    selection: { start: 10, end: 20 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan, { deletes: ["H"], recolor: null, creates: [] })
})

test("other colour, untouched selection recolours", () => {
  const plan = planHighlightEdit({
    color: "red" as never,
    selection: { start: 10, end: 20 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan.recolor, { uuid: "H", color: "red" })
})

test("shrunk in the middle, same colour splits in two", () => {
  const plan = planHighlightEdit({
    color: "yellow" as never,
    selection: { start: 13, end: 16 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan.deletes, ["H"])
  assert.deepEqual(plan.creates, [
    { start: 10, end: 13, color: "yellow" },
    { start: 16, end: 20, color: "yellow" },
  ])
})

test("shrunk on the edge, same colour leaves one", () => {
  const plan = planHighlightEdit({
    color: "yellow" as never,
    selection: { start: 10, end: 16 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan.creates, [{ start: 16, end: 20, color: "yellow" }])
})

test("shrunk, other colour repaints that part", () => {
  const plan = planHighlightEdit({
    color: "red" as never,
    selection: { start: 13, end: 16 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan.creates, [
    { start: 10, end: 13, color: "yellow" },
    { start: 16, end: 20, color: "yellow" },
    { start: 13, end: 16, color: "red" },
  ])
})

test("grown swallows a neighbour", () => {
  const plan = planHighlightEdit({
    color: "green" as never,
    selection: { start: 5, end: 25 },
    active,
    highlights: [...others, { id: "N" as never, start: 24, end: 30 }],
  })
  assert.deepEqual(plan.deletes, ["H", "N"])
  assert.deepEqual(plan.creates, [{ start: 5, end: 30, color: "green" }])
})

test("shifted sideways replaces the old one", () => {
  const plan = planHighlightEdit({
    color: "green" as never,
    selection: { start: 15, end: 25 },
    active,
    highlights: others,
  })
  assert.deepEqual(plan.deletes, ["H"])
  assert.deepEqual(plan.creates, [{ start: 15, end: 25, color: "green" }])
})

test("fresh selection merges what it touches", () => {
  const plan = planHighlightEdit({
    color: "blue" as never,
    selection: { start: 18, end: 40 },
    active: null,
    highlights: others,
  })
  assert.deepEqual(plan.deletes, ["H"])
  assert.deepEqual(plan.creates, [{ start: 10, end: 40, color: "blue" }])
})

test("swatch lights only while the selection stays inside", () => {
  assert.equal(isEditingActiveHighlight(active, { start: 12, end: 18 }), true)
  assert.equal(isEditingActiveHighlight(active, { start: 10, end: 20 }), true)
  assert.equal(isEditingActiveHighlight(active, { start: 9, end: 20 }), false)
  assert.equal(isEditingActiveHighlight(active, { start: 15, end: 25 }), false)
  assert.equal(isEditingActiveHighlight(null, { start: 1, end: 2 }), false)
})
