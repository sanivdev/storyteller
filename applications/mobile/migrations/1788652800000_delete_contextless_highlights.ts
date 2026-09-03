import { type Kysely } from "kysely"

interface HighlightTable {
  uuid: string
  context: string | null
}

interface DB {
  highlight: HighlightTable
}

/**
 * Highlights made before the paragraph was captured (see
 * 1788393600000_add_context_to_highlight) carry only Readium's own anchor: a
 * flat 200 characters that starts and stops mid-sentence, and runs straight
 * through block boundaries. They read badly in the list and cannot be
 * exported at all, so the reader chose to be rid of them.
 *
 * There is no way back: the paragraph they lack was never written down.
 */
export async function up(db: Kysely<DB>): Promise<void> {
  await db.deleteFrom("highlight").where("context", "is", null).execute()
}
