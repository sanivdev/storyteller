import { skipToken } from "@reduxjs/toolkit/query"
import { router, useGlobalSearchParams } from "expo-router"
import { Search } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, FlatList, View } from "react-native"

import {
  readerFormSheetGrabberHeight,
  useReaderFormSheetScrollPaddingBottom,
} from "@/components/toolbarItems/readerFormSheetLayout"
import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icon"
import { Input } from "@/components/ui/input"
import { Text } from "@/components/ui/text"
import { useBookTextSearch } from "@/hooks/useBookTextSearch"
import { type ReadiumLocator } from "@/modules/readium/src/Readium.types"
import { navItemPressed } from "@/store/actions"
import { useAppDispatch } from "@/store/appState"
import { useGetBookQuery } from "@/store/localApi"
import { type UUID } from "@/uuid"

type BookSearchParams = {
  uuid?: UUID
}

const MAX_BEFORE_LENGTH = 48
const MAX_AFTER_LENGTH = 160

/**
 * Readium hands us up to 200 characters on either side of the match. Keep the
 * lead-in short enough that the match itself is always visible in the row.
 */
function trimBefore(before: string) {
  const collapsed = before.replace(/\s+/g, " ")
  if (collapsed.length <= MAX_BEFORE_LENGTH) return collapsed.trimStart()

  const tail = collapsed.slice(-MAX_BEFORE_LENGTH)
  const wordStart = tail.indexOf(" ")
  return `…${(wordStart === -1 ? tail : tail.slice(wordStart + 1)).trimStart()}`
}

function trimAfter(after: string) {
  const collapsed = after.replace(/\s+/g, " ")
  if (collapsed.length <= MAX_AFTER_LENGTH) return collapsed.trimEnd()

  const head = collapsed.slice(0, MAX_AFTER_LENGTH)
  const wordEnd = head.lastIndexOf(" ")
  return `${(wordEnd === -1 ? head : head.slice(0, wordEnd)).trimEnd()}…`
}

export default function BookSearchScreen() {
  const { uuid } = useGlobalSearchParams<BookSearchParams>()
  const [query, setQuery] = useState("")

  const dispatch = useAppDispatch()
  const { data: book } = useGetBookQuery(uuid ? { uuid } : skipToken)

  const { results, isSearching, hasSearched } = useBookTextSearch(uuid, query)
  const paddingBottom = useReaderFormSheetScrollPaddingBottom()

  function onResultPress(locator: ReadiumLocator) {
    if (!book) return

    dispatch(
      navItemPressed({
        bookUuid: book.uuid,
        locator,
        timestamp: Date.now(),
        currentLocator: book.position?.locator,
        searchResult: true,
      }),
    )

    router.dismiss()
  }

  return (
    <View className="bg-background flex-1 overflow-hidden">
      <View
        className="items-center justify-center"
        style={{ height: readerFormSheetGrabberHeight }}
      >
        <View className="bg-muted-foreground/40 h-1 w-12 rounded-full" />
      </View>

      <View className="border-border border-b px-4 pt-1 pb-3">
        <View className="relative justify-center">
          <View className="absolute left-3 z-10">
            <Icon
              as={Search}
              size={18}
              className="text-muted-foreground"
              strokeWidth={2.5}
            />
          </View>
          <Input
            className="pl-9"
            accessibilityLabel="Search in this book"
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            maxFontSizeMultiplier={2}
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            returnKeyType="search"
          />
        </View>
      </View>

      <FlatList
        className="flex-1"
        data={results}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom }}
        keyExtractor={(locator, index) => `${locator.href}-${index}`}
        renderItem={({ item: locator }) => (
          <SearchResult locator={locator} onPress={onResultPress} />
        )}
        ListFooterComponent={
          isSearching ? (
            <View className="py-6">
              <ActivityIndicator />
            </View>
          ) : null
        }
        ListEmptyComponent={
          !isSearching && hasSearched ? (
            <View className="px-6 py-10">
              <Text className="text-muted-foreground text-center text-sm">
                No results
              </Text>
            </View>
          ) : null
        }
      />
    </View>
  )
}

function SearchResult({
  locator,
  onPress,
}: {
  locator: ReadiumLocator
  onPress: (locator: ReadiumLocator) => void
}) {
  const before = trimBefore(locator.text?.before ?? "")
  const highlight = locator.text?.highlight ?? ""
  const after = trimAfter(locator.text?.after ?? "")

  return (
    <Button
      variant="ghost"
      onPress={() => onPress(locator)}
      className="border-border h-auto items-stretch justify-start rounded-none border-b px-6 py-4 sm:h-auto"
    >
      <View className="w-full gap-1">
        {!!locator.title && (
          <Text className="text-sm font-bold" numberOfLines={1}>
            {locator.title}
          </Text>
        )}
        <Text className="text-sm leading-5" numberOfLines={3}>
          {before}
          <Text className="text-sm font-bold">{highlight}</Text>
          {after}
        </Text>
      </View>
    </Button>
  )
}
