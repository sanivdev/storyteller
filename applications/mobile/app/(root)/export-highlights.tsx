import * as FileSystem from "expo-file-system/legacy"
import * as Sharing from "expo-sharing"
import { useMemo, useState } from "react"
import { ActivityIndicator, FlatList, Pressable, View } from "react-native"

import {
  readerFormSheetGrabberHeight,
  useReaderFormSheetScrollPaddingBottom,
} from "@/components/toolbarItems/readerFormSheetLayout"
import { Text } from "@/components/ui/text"
import { type BookWithRelations } from "@/database/books"
import { highlightsFilename, highlightsToMarkdown } from "@/lib/highlightExport"
import { logger } from "@/logger"
import {
  useLazyGetBookHighlightsQuery,
  useListBooksQuery,
  useListHighlightedBookUuidsQuery,
} from "@/store/localApi"
import { type UUID } from "@/uuid"

const EMPTY_BOOKS: BookWithRelations[] = []

export default function ExportHighlightsScreen() {
  const paddingBottom = useReaderFormSheetScrollPaddingBottom()

  const { data: books = EMPTY_BOOKS } = useListBooksQuery()
  const { data: highlightedUuids, isLoading } =
    useListHighlightedBookUuidsQuery()
  const [getHighlights] = useLazyGetBookHighlightsQuery()

  // The book being written out, so its row can say so: building the file and
  // handing it to iOS takes long enough to look like a tap that did nothing.
  const [exporting, setExporting] = useState<UUID | null>(null)

  const withHighlights = useMemo(() => {
    if (!highlightedUuids) return null

    const has = new Set(highlightedUuids)

    return books
      .filter((book) => has.has(book.uuid))
      .sort((a, b) => a.title.localeCompare(b.title))
  }, [books, highlightedUuids])

  async function exportBook(book: BookWithRelations) {
    if (exporting) return
    setExporting(book.uuid)

    try {
      const highlights = await getHighlights({ bookUuid: book.uuid }).unwrap()
      const markdown = highlightsToMarkdown(book, highlights)

      // The share sheet names the file after whatever it is handed, so the
      // export is written under the book's own title rather than a temporary
      // name. The cache directory is iOS's to empty, and the file has served
      // its purpose the moment the sheet closes.
      const uri = `${FileSystem.cacheDirectory}${encodeURIComponent(
        highlightsFilename(book.title),
      )}`

      await FileSystem.writeAsStringAsync(uri, markdown, { encoding: "utf8" })

      await Sharing.shareAsync(uri, {
        dialogTitle: book.title,
        mimeType: "text/markdown",
        UTI: "net.daringfireball.markdown",
      })
    } catch (error) {
      logger.error(`Failed to export highlights for ${book.title}`)
      logger.error(error)
    } finally {
      setExporting(null)
    }
  }

  return (
    <View className="bg-background flex-1 overflow-hidden">
      <View
        className="items-center justify-center"
        style={{ height: readerFormSheetGrabberHeight }}
      >
        <View className="bg-muted-foreground/40 h-1 w-12 rounded-full" />
      </View>

      <View className="border-border border-b px-5 pt-1 pb-3">
        <Text className="text-xl font-semibold" maxFontSizeMultiplier={1.4}>
          Export highlights
        </Text>
      </View>

      <FlatList
        className="flex-1"
        data={withHighlights ?? EMPTY_BOOKS}
        contentContainerStyle={{ paddingBottom }}
        keyExtractor={(book) => book.uuid}
        renderItem={({ item: book }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Export highlights from ${book.title}`}
            disabled={!!exporting}
            className="border-border/60 flex-row items-center gap-3 border-b px-5 py-3.5 active:opacity-60"
            onPress={() => {
              exportBook(book)
            }}
          >
            <View className="shrink grow">
              <Text numberOfLines={2} maxFontSizeMultiplier={1.4}>
                {book.title}
              </Text>
              {!!book.authors[0] && (
                <Text
                  className="text-muted-foreground text-sm"
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.4}
                >
                  {book.authors[0].name}
                </Text>
              )}
            </View>
            {exporting === book.uuid && <ActivityIndicator />}
          </Pressable>
        )}
        ListEmptyComponent={
          isLoading || !withHighlights ? null : (
            <View className="px-8 py-12">
              <Text className="text-muted-foreground text-center">
                No highlights yet! Try adding some by long pressing on the text
                while you read.
              </Text>
            </View>
          )
        }
      />
    </View>
  )
}
