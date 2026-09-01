import { useEffect, useState } from "react"

import {
  closeBookSearch,
  nextBookSearchResults,
  startBookSearch,
} from "@/modules/readium"
import { type ReadiumLocator } from "@/modules/readium/src/Readium.types"
import { type UUID } from "@/uuid"

const DEBOUNCE_MS = 200
const MIN_QUERY_LENGTH = 2
const MAX_RESULTS = 500

const EMPTY_RESULTS: ReadiumLocator[] = []

export type BookTextSearch = {
  results: ReadiumLocator[]
  isSearching: boolean
  /** True once the query is long enough to have been searched for. */
  hasSearched: boolean
}

/**
 * Runs a full text search through the book as the query is typed.
 *
 * Readium scans one chapter per round trip, so results are appended as they
 * are found rather than after the whole book has been read. A new query
 * abandons the previous search.
 */
export function useBookTextSearch(
  bookUuid: UUID | undefined,
  query: string,
): BookTextSearch {
  const [results, setResults] = useState<ReadiumLocator[]>(EMPTY_RESULTS)
  const [isSearching, setIsSearching] = useState(false)

  const trimmed = query.trim()
  const hasSearched = trimmed.length >= MIN_QUERY_LENGTH

  useEffect(() => {
    if (!bookUuid || trimmed.length < MIN_QUERY_LENGTH) {
      setResults(EMPTY_RESULTS)
      setIsSearching(false)
      return
    }

    let cancelled = false
    let searchId: string | null = null

    const timeout = setTimeout(async () => {
      setResults(EMPTY_RESULTS)
      setIsSearching(true)

      try {
        searchId = await startBookSearch(bookUuid, trimmed)

        let found = 0
        while (!cancelled && found < MAX_RESULTS) {
          const batch = await nextBookSearchResults(searchId)
          if (batch === null) break
          if (cancelled) break
          if (batch.length) {
            found += batch.length
            setResults((previous) => [...previous, ...batch])
          }
        }
      } catch (error) {
        console.error("Book search failed", error)
      } finally {
        if (searchId) void closeBookSearch(searchId)
        if (!cancelled) setIsSearching(false)
      }
    }, DEBOUNCE_MS)

    return () => {
      cancelled = true
      clearTimeout(timeout)
      if (searchId) void closeBookSearch(searchId)
    }
  }, [bookUuid, trimmed])

  return { results, isSearching, hasSearched }
}
