import { type Highlight } from "@/database/highlights"

/**
 * A highlight as a Markdown paragraph: the block it was made in, with the
 * highlighted words wrapped in Obsidian's `==` marks.
 *
 * The block comes from `highlight.context`, captured in the page when the
 * highlight was made (`blockContext` in EPUBView.swift). It is the paragraph
 * itself, not the locator's before/after - those are Readium's anchor, cut to
 * a flat 200 characters that runs straight through block boundaries.
 * Highlights old enough to have no block were deleted by
 * 1788652800000_delete_contextless_highlights, so anything still in the
 * database can be exported.
 */
export function highlightToMarkdown(highlight: Highlight) {
  const words = collapse(highlight.locator.text?.highlight ?? "")
  if (!words) return null

  const beforeSource = highlight.context?.before ?? ""
  const afterSource = highlight.context?.after ?? ""

  const before = collapse(beforeSource)
  const after = collapse(afterSource)

  // Collapsing loses the space that sat against the selection, and putting one
  // back unconditionally would push the block's own punctuation off the words:
  // a highlight ending mid-sentence resumes on ", and", not on " , and". So
  // the join follows what the page had.
  const lead = before ? `${before}${/\s$/.test(beforeSource) ? " " : ""}` : ""
  const tail = after ? `${/^\s/.test(afterSource) ? " " : ""}${after}` : ""

  return `${lead}==${words}==${tail}`
}

function collapse(text: string) {
  return text.replace(/\s+/g, " ").trim()
}

export function highlightsToMarkdown(
  book: { title: string; authors: { name: string }[] },
  highlights: Highlight[],
  exportedAt = new Date(),
) {
  const passages = highlights
    .map(highlightToMarkdown)
    .filter((passage): passage is string => passage !== null)

  const author = book.authors[0]?.name
  const count = `${passages.length} highlight${passages.length === 1 ? "" : "s"}`
  const date = exportedAt.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  })

  const subtitle = [author, count, date].filter(Boolean).join(" · ")

  return `# ${book.title}\n\n*${subtitle}*\n\n---\n\n${passages.join("\n\n")}\n`
}

/**
 * A filename the share sheet can hand to Files or Obsidian as-is. Anything a
 * filesystem could read as a path separator, or that iOS hides a file for,
 * goes; a title made of nothing else falls back to a name rather than to an
 * empty one.
 */
export function highlightsFilename(title: string) {
  const stem = title
    .replace(/[/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim()

  return `${stem || "highlights"}.md`
}
