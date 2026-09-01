import { useLocalSearchParams, useSegments } from "expo-router"
import { useEffect } from "react"

import { Epub } from "@/components/Epub"
import { LoadingView } from "@/components/LoadingView"
import { useIsFocused } from "@/hooks/useIsFocused"
import { useAppDispatch, useAppSelector } from "@/store/appState"
import { useGetBookQuery } from "@/store/localApi"
import { bookshelfSlice } from "@/store/slices/bookshelfSlice"
import { type UUID } from "@/uuid"

export default function BookScreen() {
  const { uuid, format } = useLocalSearchParams() as {
    uuid: UUID
    format: "readaloud" | "ebook"
  }

  const dispatch = useAppDispatch()

  const { data: book } = useGetBookQuery({ uuid })
  const locator = book?.position?.locator

  const isFocused = useIsFocused()
  const segments = useSegments()
  const isReaderSheetOpen =
    segments.includes("navigation-menu") ||
    segments.includes("speed-menu") ||
    segments.includes("reading-settings") ||
    segments.includes("book-search") ||
    segments.includes("footnote")

  const isAudioLoading = useAppSelector(
    (state) => state.bookshelf.isAudioLoading,
  )
  // The reader stays mounted while the app is in the background. Tearing it
  // down rebuilt the Readium WebView on every return, and it came back at the
  // last *saved* locator - which lags behind the screen, and is re-anchored a
  // third of the way down - so each trip to another app quietly walked the
  // reader backwards.
  const showEpub =
    !!book && !!locator && (isFocused || isReaderSheetOpen) && !isAudioLoading

  useEffect(() => {
    dispatch(bookshelfSlice.actions.bookOpened({ bookUuid: uuid, format }))
  }, [dispatch, format, uuid])

  useEffect(() => {
    dispatch(
      bookshelfSlice.actions.playbackSpeedContextChanged({
        context: format === "readaloud" && showEpub ? "reading" : "listening",
      }),
    )

    return () => {
      dispatch(
        bookshelfSlice.actions.playbackSpeedContextChanged({
          context: "listening",
        }),
      )
    }
  }, [dispatch, format, showEpub])

  if (!showEpub || !book || !locator) return <LoadingView />

  return <Epub key={book.uuid} format={format} book={book} locator={locator} />
}
