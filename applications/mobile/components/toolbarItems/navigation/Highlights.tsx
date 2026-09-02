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
 * The passage shown around a highlight, cut back to the sentence it sits in.
 *
 * The text comes from one of two places. New highlights carry the paragraph
 * they were made in, captured at the time (`blockContext` in EPUBView.swift).
 * Older ones only have the locator's own before/after - Readium's anchor, a
 * flat 200 characters that runs straight through paragraph boundaries - so
 * they can start mid-sentence, or in the block before.
 *
 * `whole` says which: a paragraph starts and ends where it says it does, so
 * finding no sentence boundary in it means the sentence simply is the
 * paragraph. An anchor cut with no boundary in it was truncated, and says so
 * with an ellipsis.
 */
const SENTENCE_END = /[.!?\u2026]["'\u201d\u2019\u00bb)\]]*/

/**
 * What a sentence may start with. Requiring a capital is what keeps "Mr." and
 * "J. R. R." from splitting a sentence in two - but a sentence can also open
 * on a quote, a bracket or a dash, and an attribution line ("- Princess
 * Irulan") opens on a dash every time.
 */
const SENTENCE_START = `["'\u201c\u2018\u00ab(\\[\u2014\u2013\\-\\p{Lu}]`

function sentenceBefore(before: string, whole: boolean) {
  const collapsed = before.replace(/\s+/g, " ")
  if (!collapsed.trim()) return ""

  const boundary = new RegExp(
    `${SENTENCE_END.source}\\s+(?=${SENTENCE_START})`,
    "gu",
  )

  let start = -1
  for (const match of collapsed.matchAll(boundary)) {
    start = (match.index ?? 0) + match[0].length
  }

  if (start !== -1) return collapsed.slice(start)
  return whole ? collapsed.trimStart() : `\u2026${collapsed.trimStart()}`
}

function sentenceAfter(after: string, whole: boolean) {
  const collapsed = after.replace(/\s+/g, " ")
  if (!collapsed.trim()) return ""

  const end = new RegExp(`${SENTENCE_END.source}(?=\\s|$)`, "u").exec(collapsed)

  if (end) return collapsed.slice(0, end.index + end[0].length)
  return whole ? collapsed.trimEnd() : `${collapsed.trimEnd()}\u2026`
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
                {sentenceBefore(
                  highlight.context?.before ??
                    highlight.locator.text?.before ??
                    "",
                  highlight.context !== null,
                )}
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
                {sentenceAfter(
                  highlight.context?.after ??
                    highlight.locator.text?.after ??
                    "",
                  highlight.context !== null,
                )}
              </Text>
            </Text>
          </Button>
        </View>
      ))}
    </ScrollView>
  )
}
