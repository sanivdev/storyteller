import * as DocumentPicker from "expo-document-picker"
import { Link, useRouter } from "expo-router"
import { Ellipsis, Search } from "lucide-react-native"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  FlatList,
  Image,
  RefreshControl,
  TouchableOpacity,
  View,
} from "react-native"

import { BookThumbnail } from "@/components/BookThumbnail"
import { MiniPlayerWidget } from "@/components/MiniPlayerWidget"
import { Group } from "@/components/ui/Group"
import { GlassBar, GlassIconButton } from "@/components/ui/glass"
import { Icon } from "@/components/ui/icon"
import { Menu } from "@/components/ui/menu"
import { Text } from "@/components/ui/text"
import { type BookWithRelations } from "@/database/books"
import {
  GRID_COLUMN_GAP,
  GRID_ROW_GAP,
  useGridLayout,
} from "@/hooks/useGridLayout"
import { useIsFocused } from "@/hooks/useIsFocused"
import { useListAllServerBooks } from "@/hooks/useListAllServerBooks"
import { bookImported } from "@/store/actions"
import { useAppDispatch, useAppSelector } from "@/store/appState"
import { useListBooksQuery as useListLocalBooksQuery } from "@/store/localApi"
import {
  getCurrentlyPlayingBookUuid,
  getCurrentlyPlayingFormat,
} from "@/store/selectors/bookshelfSelectors"

const HORIZONTAL_PADDING = 20
/** Room for the mini player, which only floats over the list when it's shown. */
const MINI_PLAYER_PADDING = 160

const EMPTY_BOOKS: BookWithRelations[] = []

function isDownloaded(book: BookWithRelations) {
  return (
    book.audiobook?.downloadStatus === "DOWNLOADED" ||
    book.ebook?.downloadStatus === "DOWNLOADED" ||
    book.readaloud?.downloadStatus === "DOWNLOADED"
  )
}

/** Mirrors useAvailableFormats: what the server will actually hand over. */
function hasAvailableFormat(book: BookWithRelations) {
  if (book.ebook || book.audiobook) return true

  return (
    book.readaloud?.status === "ALIGNED" ||
    (!!book.readaloud && book.readaloud.downloadStatus !== "NONE")
  )
}

async function pickBookFile() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/epub+zip", "application/epub"],
    copyToCacheDirectory: true,
  })

  if (result.canceled || !result.assets[0]) return null

  return result.assets[0].uri
}

export default function Home() {
  const router = useRouter()
  const dispatch = useAppDispatch()

  const { isLoading, refetch } = useListAllServerBooks()
  const { data: liveBooks = EMPTY_BOOKS } = useListLocalBooksQuery()

  const staleBooksRef = useRef<BookWithRelations[]>(liveBooks)

  const isFocused = useIsFocused()
  const books = isFocused ? liveBooks : staleBooksRef.current

  useEffect(() => {
    if (isFocused) {
      staleBooksRef.current = liveBooks
    }
  }, [isFocused, liveBooks])

  // Downloaded books first, then everything the server offers but that isn't
  // on the device yet, so the shelf shows the whole library rather than only
  // what has been fetched.
  const shelf = useMemo(() => {
    const newestFirst = (a: BookWithRelations, b: BookWithRelations) =>
      new Date(b.createdAt).valueOf() - new Date(a.createdAt).valueOf()

    const downloaded = books.filter(isDownloaded).sort(newestFirst)
    const availableOnServer = books
      .filter((book) => !isDownloaded(book) && hasAvailableFormat(book))
      .sort(newestFirst)

    return [...downloaded, ...availableOnServer]
  }, [books])

  const playingBookUuid = useAppSelector(getCurrentlyPlayingBookUuid)
  const playingFormat = useAppSelector(getCurrentlyPlayingFormat)
  const miniPlayerShown = !!playingBookUuid && playingFormat !== "ebook"

  const listRef = useRef<FlatList<BookWithRelations>>(null)

  // The header floats over the list so book covers refract through the glass;
  // the content is padded by however tall the bar turns out to be.
  const [headerHeight, setHeaderHeight] = useState(0)

  const { columns, itemWidth } = useGridLayout(HORIZONTAL_PADDING)

  return (
    <View className="flex-1 bg-transparent">
      <FlatList
        ref={listRef}
        data={shelf}
        // FlatList can't change its column count in place, so remount on rotation.
        key={columns}
        numColumns={columns}
        keyExtractor={(book) => book.uuid}
        // Nothing below the covers, so short libraries shouldn't scroll at all.
        alwaysBounceVertical={false}
        columnWrapperStyle={{ gap: GRID_COLUMN_GAP }}
        contentContainerStyle={{
          gap: GRID_ROW_GAP,
          paddingHorizontal: HORIZONTAL_PADDING,
          paddingTop: headerHeight + 8,
          paddingBottom: miniPlayerShown ? MINI_PLAYER_PADDING : GRID_ROW_GAP,
        }}
        renderItem={({ item: book }) => (
          <BookThumbnail
            book={book}
            width={itemWidth}
            showMetadata={false}
            showDownloadAffordance
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            progressViewOffset={headerHeight}
            onRefresh={() => {
              refetch()
            }}
          />
        }
        ListEmptyComponent={
          <View className="bg-border gap-4 rounded p-4">
            <Text>You don’t have any books available, yet!</Text>
            <Text>
              You can{" "}
              <Link href="/server">
                <Text className="text-link">
                  connect to a Storyteller instance
                </Text>
              </Link>{" "}
              to download some.
            </Text>
          </View>
        }
      />
      <View
        className="absolute top-0 right-0 left-0 z-50"
        onLayout={(event) => {
          const { height } = event.nativeEvent.layout
          setHeaderHeight((current) => (current === height ? current : height))
        }}
      >
        <GlassBar
          style={{
            borderBottomLeftRadius: 28,
            borderBottomRightRadius: 28,
            overflow: "hidden",
          }}
        >
          <Group className="pt-safe w-full items-center gap-2 pr-3 pb-2 pl-5">
            <TouchableOpacity
              accessibilityLabel="Scroll to top"
              accessibilityRole="button"
              onPress={() => {
                listRef.current?.scrollToOffset({ offset: 0, animated: true })
              }}
            >
              <Image
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                source={require("../../assets/Storyteller_Logo.png")}
                className="h-10 w-10"
              />
            </TouchableOpacity>
            <Text className="font-youngserif grow text-3xl" numberOfLines={1}>
              Library
            </Text>
            <GlassIconButton
              accessibilityLabel="Search books"
              onPress={() => router.push("/search")}
            >
              <Icon as={Search} size={22} className="text-primary" />
            </GlassIconButton>
            <Menu
              actions={[
                {
                  id: "import-book",
                  title: "Import book",
                  onPress: async () => {
                    const uri = await pickBookFile()
                    if (uri) dispatch(bookImported({ url: uri, from: "home" }))
                  },
                },
                {
                  id: "export-highlights",
                  title: "Export highlights",
                  onPress: () => router.push("/export-highlights"),
                },
                {
                  id: "settings",
                  title: "Settings",
                  onPress: () => router.push("/settings"),
                },
              ]}
            >
              <GlassIconButton accessibilityLabel="Open home menu">
                <Icon as={Ellipsis} size={24} className="text-primary" />
              </GlassIconButton>
            </Menu>
          </Group>
        </GlassBar>
      </View>
      <MiniPlayerWidget />
    </View>
  )
}
