import { type HighlightTint } from "@/colors"
import {
  type HighlightSpan,
  type TextSpan,
} from "@/modules/readium/src/Readium.types"
import { type UUID } from "@/uuid"

/** The highlight a tap opened the menu on, with the colour it was drawn in. */
export type ActiveHighlight = HighlightSpan & { color: HighlightTint }

/**
 * What tapping a colour does to the book. Every case ends up as some rows to
 * delete, one to recolour, and some to create: a highlight is never edited in
 * place, since its stored locator is a quote of the words it covers.
 */
export type HighlightPlan = {
  deletes: UUID[]
  recolor: { uuid: UUID; color: HighlightTint } | null
  creates: (TextSpan & { color: HighlightTint })[]
}

const emptyPlan: HighlightPlan = { deletes: [], recolor: null, creates: [] }

function overlaps(a: TextSpan, b: TextSpan) {
  return a.start < b.end && b.start < a.end
}

function isSameSpan(a: TextSpan, b: TextSpan) {
  return a.start === b.start && a.end === b.end
}

/** Contained, edges included: the reader shrank the selection, or left it alone. */
function isWithin(inner: TextSpan, outer: TextSpan) {
  return inner.start >= outer.start && inner.end <= outer.end
}

/**
 * Whether the colour picker shows the active highlight's colour as selected.
 *
 * It stays lit exactly while tapping a colour still acts on *this* highlight:
 * the selection unchanged (tap the same colour and it goes away) or pulled in
 * (tap the same colour and that part of it goes away). The moment the selection
 * grows past its edges, a tap makes a different highlight instead, and the
 * picker says so by showing nothing as selected.
 */
export function isEditingActiveHighlight(
  active: ActiveHighlight | null,
  selection: TextSpan | null,
) {
  if (!active) return false
  if (!selection) return true
  return isWithin(selection, active)
}

/**
 * Merging rule: a word belongs to one highlight and one only. A new highlight
 * swallows every highlight it touches, so overlapping ones can never coexist.
 */
function union(spans: TextSpan[]): TextSpan {
  return {
    start: Math.min(...spans.map((span) => span.start)),
    end: Math.max(...spans.map((span) => span.end)),
  }
}

export function planHighlightEdit({
  color,
  selection,
  active,
  highlights,
}: {
  color: HighlightTint
  selection: TextSpan | null
  active: ActiveHighlight | null
  highlights: HighlightSpan[]
}): HighlightPlan {
  if (active && isEditingActiveHighlight(active, selection)) {
    const span = selection ?? active

    // Untouched selection: the plain tap on a highlight. Same colour removes it,
    // another colour repaints it.
    if (isSameSpan(span, active)) {
      if (color === active.color) return { ...emptyPlan, deletes: [active.id] }
      return { ...emptyPlan, recolor: { uuid: active.id, color } }
    }

    // Pulled in: the selected part is taken out of the highlight - dropped
    // altogether if the colour tapped is its own, repainted otherwise - and
    // whatever it leaves on either side lives on in the original colour.
    const remainders: (TextSpan & { color: HighlightTint })[] = []
    if (span.start > active.start) {
      remainders.push({
        start: active.start,
        end: span.start,
        color: active.color,
      })
    }
    if (span.end < active.end) {
      remainders.push({ start: span.end, end: active.end, color: active.color })
    }

    return {
      deletes: [active.id],
      recolor: null,
      creates:
        color === active.color
          ? remainders
          : [...remainders, { ...span, color }],
    }
  }

  if (!selection) return emptyPlan

  // Everything else - a fresh selection, one dragged past the edges of the
  // highlight it came from, one dragged off to the side - makes a single
  // highlight out of the selection and of every highlight it runs into. The one
  // being edited is replaced rather than merged: its old extent is gone.
  const swallowed = highlights.filter(
    (highlight) =>
      highlight.id !== active?.id && overlaps(highlight, selection),
  )

  return {
    deletes: [
      ...(active ? [active.id] : []),
      ...swallowed.map((highlight) => highlight.id),
    ],
    recolor: null,
    creates: [{ ...union([selection, ...swallowed]), color }],
  }
}
