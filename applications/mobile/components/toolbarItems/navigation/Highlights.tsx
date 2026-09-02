import { skipToken } from "@reduxjs/toolkit/query"
import deepmerge from "deepmerge"
import { useMemo } from "react"
import { View } from "react-native"
import { ScrollView } from "react-native-gesture-handler"

import { highlightTints } from "@/colors"
import { useReaderFormSheetScrollPaddingBottom } from "@/components/toolbarItems/readerFormSheetLayout"
import { Stack } from "@/components/ui/Stack"
import { Button } from "@/components/ui/button"
import { Text } from "@/components/ui/text"
import { useColorTheme } from "@/hooks/useColorTheme"
import { navItemPressed } from "@/store/actions"
import { useAppDispatch } from "@/store/appState"
import {
  useGetBookHighlightsQuery,
  useGetBookPreferencesQuery,
  useGetBookQuery,
  useGetGlobalPreferencesQuery,
} from "@/store/localApi"
import { type UUID } from "@/uuid"

/**
 * Readium hands us up to 200 characters on either side of the highlight, cropped
 * at a word boundary (`locatorTextForSpan` in EPUBView.swift). We want the
 * sentence the highlight sits in, so we cut that context back to the nearest
 * sentence boundary on each side.
 *
 * A boundary is terminal punctuation, plus any closing quote or bracket that
 * belongs to it, followed by whitespace. Requiring the next word to start with a
 * capital (or a quote) keeps abbreviations - "Mr. Halleck", "J. R. R." - from
 * splitting the sentence in two.
 *
 * When no boundary is in reach, the sentence runs past what Readium gave us:
 * we show the whole context and mark the cut with an ellipsis.
 */
const SENTENCE_END = /[.!?\u2026]["'\u201d\u2019\u00bb)\]]*/

function sentenceBefore(before: string) {
  const collapsed = before.replace(/\s+/g, " ")
  if (!collapsed.trim()) return ""

  const boundary = new RegExp(
    `${SENTENCE_END.source}\\s+(?=["'\u201c\u2018\u00ab(\\p{Lu}])`,
    "gu",
  )

  let start = -1
  for (const match of collapsed.matchAll(boundary)) {
    start = (match.index ?? 0) + match[0].length
  }

  if (start === -1) return `\u2026${collapsed.trimStart()}`
  return collapsed.slice(start)
}

function sentenceAfter(after: string) {
  const collapsed = after.replace(/\s+/g, " ")
  if (!collapsed.trim()) return ""

  const end = new RegExp(`${SENTENCE_END.source}(?=\\s|$)`, "u").exec(collapsed)

  if (!end) return `${collapsed.trimEnd()}\u2026`
  return collapsed.slice(0, end.index + end[0].length)
}

interface Props {
  bookUuid?: UUID | undefined
  format?: "readaloud" | "ebook" | "audiobook" | undefined
  onClose?: () => void
}

export function Highlights({ bookUuid, onClose }: Props) {
  const paddingBottom = useReaderFormSheetScrollPaddingBottom()
  const dispatch = useAppDispatch()
  const { dark } = useColorTheme()
  const { data: highlights } = useGetBookHighlightsQuery(
    bookUuid ? { bookUuid } : skipToken,
  )
  const { data: book } = useGetBookQuery(
    bookUuid ? { uuid: bookUuid } : skipToken,
  )

  const { data: bookPreferences } = useGetBookPreferencesQuery(
    bookUuid ? { uuid: bookUuid } : skipToken,
  )

  const { data: globalPreferences } = useGetGlobalPreferencesQuery()

  const preferences = useMemo(
    () =>
      bookPreferences
        ? globalPreferences && deepmerge(globalPreferences, bookPreferences)
        : globalPreferences,
    [globalPreferences, bookPreferences],
  )

  if (!highlights || !bookUuid) return null

  if (!highlights.length) {
    return (
      <Stack className="flex-1 items-center justify-center px-8 py-12">
        <Text className="text-muted-foreground text-center">
          No highlights yet! Try adding some by long pressing on the text to
          make a selection.
        </Text>
      </Stack>
    )
  }

  return (
    <ScrollView
      className="flex-1"
      contentContainerClassName="px-2 pt-2"
      contentContainerStyle={{ paddingBottom }}
    >
      {highlights.map((highlight) => (
        // The passages read as a list on their own, in reading order. A chapter
        // title above each one only repeated itself down the page.
        <View key={highlight.uuid} className="py-1.5">
          <Button
            onPress={async () => {
              dispatch(
                navItemPressed({
                  bookUuid,
                  locator: highlight.locator,
                  timestamp: Date.now(),
                  currentLocator: book?.position?.locator,
                  highlightUuid: highlight.uuid,
                }),
              )
              onClose?.()
            }}
            variant="ghost"
            className="active:bg-secondary h-auto flex-col items-start rounded-md border border-transparent px-3 py-3 sm:h-auto"
          >
            <Text
              className="text-sm leading-6"
              style={{ fontFamily: preferences?.typography?.fontFamily }}
            >
              <Text className="text-muted-foreground text-sm leading-6">
                {sentenceBefore(highlight.locator.text?.before ?? "")}
              </Text>
              <Text
                className="text-sm leading-6"
                style={{
                  backgroundColor:
                    highlightTints[dark ? "dark" : "light"][highlight.color],
                }}
              >
                {highlight.locator.text?.highlight ?? ""}
              </Text>
              <Text className="text-muted-foreground text-sm leading-6">
                {sentenceAfter(highlight.locator.text?.after ?? "")}
              </Text>
            </Text>
          </Button>
        </View>
      ))}
    </ScrollView>
  )
}
