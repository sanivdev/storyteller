import { skipToken } from "@reduxjs/toolkit/query"
import deepmerge from "deepmerge"
import { useMemo } from "react"
import { View } from "react-native"
import { ScrollView } from "react-native-gesture-handler"

import { highlightTints, highlightUnderlines } from "@/colors"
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
            {highlight.locator.text?.highlight && (
              <Text
                className="text-justify text-sm underline decoration-solid"
                style={{
                  fontFamily: preferences?.typography?.fontFamily,
                  textAlign: "left",
                  backgroundColor:
                    highlightTints[dark ? "dark" : "light"][highlight.color],
                  textDecorationColor:
                    highlightUnderlines[dark ? "dark" : "light"][
                      highlight.color
                    ],
                }}
              >
                {highlight.locator.text.highlight}
              </Text>
            )}
          </Button>
        </View>
      ))}
    </ScrollView>
  )
}
