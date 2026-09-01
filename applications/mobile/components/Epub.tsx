import deepmerge from "deepmerge"
import Constants from "expo-constants"
import { useKeepAwake } from "expo-keep-awake"
import { Tabs, useRouter } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { TouchableOpacity, View } from "react-native"

import { type BookWithRelations } from "@/database/books"
import { defaultPreferences } from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { logger } from "@/logger"
import { EPUBView } from "@/modules/readium"
import {
  type EPUBViewRef,
  type HighlightSpan,
  type ReadiumLocator,
  type TextSelection,
} from "@/modules/readium/src/Readium.types"
import { bookDoubleTapped, bookLocatorChanged } from "@/store/actions"
import { useAppDispatch, useAppSelector } from "@/store/appState"
import {
  useGetBookHighlightsQuery,
  useGetBookPreferencesQuery,
  useGetGlobalPreferencesQuery,
} from "@/store/localApi"
import { getCustomFontUrl } from "@/store/persistence/fonts"
import { getIsPlaying } from "@/store/selectors/bookshelfSelectors"
import { getShouldKeepReaderAwake } from "@/store/selectors/sleepTimerSelectors"
import { bookshelfSlice } from "@/store/slices/bookshelfSlice"

import { BackButton } from "./BackButton"
import { LoadingView } from "./LoadingView"
import { MiniPlayer } from "./MiniPlayer"
import { SelectionMenu } from "./SelectionMenu"
import { Toolbar } from "./Toolbar"
import { Group } from "./ui/Group"

type Props = {
  book: BookWithRelations
  format: "readaloud" | "ebook"
  locator: ReadiumLocator
}

function EpubKeepAwake() {
  useKeepAwake()
  return null
}

export function Epub({ book, format, locator }: Props) {
  const shouldKeepAwake = useAppSelector(getShouldKeepReaderAwake)

  const { foreground, background } = useColorTheme()
  const [activeHighlight, setActiveHighlight] = useState<HighlightSpan | null>(
    null,
  )

  const {
    data: bookPreferences,
    isLoading: isLoadingBookPreferences,
    isUninitialized: isBookPreferencesUnitialized,
  } = useGetBookPreferencesQuery({ uuid: book.uuid })

  const {
    data: globalPreferences,
    isLoading: isLoadingGlobalPreferences,
    isUninitialized: isGlobalPreferencesUninitialized,
  } = useGetGlobalPreferencesQuery()

  const isLoadingPreferences =
    isLoadingBookPreferences || isLoadingGlobalPreferences
  const isPreferencesUninitialized =
    isBookPreferencesUnitialized || isGlobalPreferencesUninitialized

  const preferences = useMemo(
    () =>
      bookPreferences
        ? globalPreferences && deepmerge(globalPreferences, bookPreferences)
        : globalPreferences,
    [globalPreferences, bookPreferences],
  )
  const { data: highlights } = useGetBookHighlightsQuery({
    bookUuid: book.uuid,
  })

  // An empty list is an instruction, not an absence: the native side wipes every
  // decoration off the page when it gets one. While the query has yet to answer
  // there is nothing to say, so the last list it gave stands.
  const lastKnownHighlights = useRef<NonNullable<typeof highlights>>([])
  if (highlights) lastKnownHighlights.current = highlights
  const drawnHighlights = highlights ?? lastKnownHighlights.current

  const customFonts = preferences?.customFonts

  // The menu stays where it opened while the reader drags the selection
  // handles; only the span underneath it changes.
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(
    null,
  )
  const [selection, setSelection] = useState<TextSelection | null>(null)
  const [toolbarHeight, setToolbarHeight] = useState(0)
  // The mini player gets out of the way as soon as the reader scrolls down, and
  // only a tap brings it back.
  const [miniPlayerHidden, setMiniPlayerHidden] = useState(false)

  const dispatch = useAppDispatch()

  const epubViewRef = useRef<EPUBViewRef | null>(null)

  const isPlaying = useAppSelector(getIsPlaying)

  useEffect(() => {
    void epubViewRef.current?.setNavigationTapsSuppressed(miniPlayerHidden)
  }, [miniPlayerHidden])

  const pendingHighlightScroll = useAppSelector(
    (state) => state.bookshelf.pendingHighlightScroll,
  )

  // Navigating to a highlight's locator only brings its part of the book on
  // screen. The highlight itself is only drawn once its chapter is laid out, so
  // keep asking for it until it is there.
  useEffect(() => {
    if (!pendingHighlightScroll) return
    if (pendingHighlightScroll.bookUuid !== book.uuid) return

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | null = null

    async function attempt(attemptsLeft: number) {
      if (cancelled) return

      let scrolled = false
      try {
        scrolled =
          (await epubViewRef.current?.scrollHighlightIntoView(
            pendingHighlightScroll!.highlightUuid,
          )) ?? false
      } catch {
        // The reader can go away while we are still asking - the book closed, the
        // view rebuilt - and the call then lands on a view that no longer exists.
        // Nothing is left to scroll, so let the request go.
        dispatch(bookshelfSlice.actions.highlightScrollCompleted())
        return
      }
      if (cancelled) return

      if (scrolled || attemptsLeft === 0) {
        dispatch(bookshelfSlice.actions.highlightScrollCompleted())
        return
      }

      timeout = setTimeout(() => void attempt(attemptsLeft - 1), 250)
    }

    void attempt(20)

    return () => {
      cancelled = true
      if (timeout) clearTimeout(timeout)
    }
  }, [pendingHighlightScroll, book.uuid, dispatch])

  // A remembered reading spot only means anything while this reader is on
  // screen.
  useEffect(
    () => () => {
      dispatch(bookshelfSlice.actions.readerLocatorForgotten())
    },
    [dispatch],
  )

  const showingFootnote = useAppSelector(
    (state) => state.bookshelf.footnoteContent !== null,
  )

  const router = useRouter()

  if (isLoadingPreferences || isPreferencesUninitialized) {
    return (
      <View className="bg-background flex-1">
        {shouldKeepAwake && <EpubKeepAwake />}
        <LoadingView />
      </View>
    )
  }

  return (
    <View className="bg-background flex-1">
      {shouldKeepAwake && <EpubKeepAwake />}
      {showingFootnote && (
        <TouchableOpacity
          className="absolute top-0 right-0 bottom-0 left-0 z-100"
          onPress={() => {
            if (!showingFootnote) return
            router.dismiss()
          }}
        />
      )}
      <Tabs.Screen options={{ tabBarStyle: { display: "none" } }} />
      <Group
        className="px-sticky bg-background border-b-foreground absolute right-0 left-0 z-3 flex-row items-center justify-between border-b"
        style={{
          paddingTop: Constants.statusBarHeight,
        }}
        onLayout={(event) => {
          setToolbarHeight(event.nativeEvent.layout.height)
        }}
      >
        <BackButton />
        <Toolbar mode="text" />
      </Group>
      {menuAnchor && (
        <SelectionMenu
          bookUuid={book.uuid}
          x={menuAnchor.x}
          y={menuAnchor.y}
          selection={selection}
          activeHighlight={activeHighlight}
          epubViewRef={epubViewRef}
          onClose={() => {
            setMenuAnchor(null)
            setSelection(null)
            setActiveHighlight(null)
          }}
        />
      )}
      <View className="z-1 flex-1">
        <EPUBView
          ref={epubViewRef}
          style={{ flex: 1 }}
          bookUuid={book.uuid}
          locator={locator}
          highlights={drawnHighlights}
          fontScale={preferences?.typography?.scale}
          lineHeight={preferences?.typography?.lineHeight}
          paragraphSpacing={
            preferences?.typography?.paragraphSpacing ??
            defaultPreferences.typography.paragraphSpacing
          }
          textAlign={preferences?.typography?.alignment}
          hyphenation={
            preferences?.typography?.hyphenation ??
            defaultPreferences.typography.hyphenation
          }
          paragraphIndent={
            preferences?.typography?.paragraphIndent ??
            defaultPreferences.typography.paragraphIndent
              ? 1
              : 0
          }
          fontFamily={preferences?.typography?.fontFamily}
          marginLeft={preferences?.layout.marginLeft}
          marginRight={preferences?.layout.marginRight}
          marginTop={Math.round(toolbarHeight)}
          readaloudColor={preferences?.readaloudColor}
          readaloudDecoratorStyle={preferences?.readaloudDecoratorStyle}
          scrollMode
          colorTheme={{ foreground, background }}
          customFonts={customFonts?.map((font) => ({
            ...font,
            uri: getCustomFontUrl(font.filename),
          }))}
          onHighlightTap={(event) => {
            const { decoration, x, y, start, end, text } = event.nativeEvent

            // Tapping a highlight selects it natively, so the menu opens on a
            // selection the reader can drag straight away. Without a span - the
            // highlight is no longer drawn on this chapter - the menu still
            // opens, on the highlight as a whole.
            setMenuAnchor({ x, y })
            setActiveHighlight({
              id: decoration,
              start: start ?? 0,
              end: end ?? 0,
            })
            setSelection(
              start !== undefined && end !== undefined
                ? { x, y, start, end, text: text ?? "" }
                : null,
            )
          }}
          onLocatorChange={(event) => {
            if (isPlaying) {
              // While the narration plays, the native view only reports a
              // locator once the narrated sentence has left the screen: the
              // reader has gone reading somewhere else. Remember where, so
              // pausing keeps their place instead of saving - and jumping back
              // to - the audio's.
              dispatch(
                bookshelfSlice.actions.readerLocatorObservedWhilePlaying({
                  bookUuid: book.uuid,
                  locator: event.nativeEvent,
                }),
              )
              return
            }

            dispatch(
              bookLocatorChanged({
                bookUuid: book.uuid,
                locator: event.nativeEvent,
                timestamp: Date.now(),
              }),
            )
          }}
          onMiddleTouch={() => {
            // A tap only ever brings the player back; with it on screen there's
            // nothing to toggle.
            setMiniPlayerHidden(false)
          }}
          onDebug={(event) => {
            // Only fires for a chapter whose injected script died partway: no
            // paragraph spacing, no margins, no end-of-chapter space, and
            // nothing on screen that says why.
            logger.error(
              `[readium spread broken: ${event.nativeEvent.tag}] ${event.nativeEvent.report}`,
            )
          }}
          onScroll={(event) => {
            // Only real gestures get here - the native side filters out the
            // scrolling it does to follow the narration - so this is the reader
            // taking over from the audio. Pausing has to leave them where they
            // are rather than save the narration's place over theirs.
            if (isPlaying) {
              dispatch(bookshelfSlice.actions.readerScrolledWhilePlaying())
            }
            // Auto scrolling follows the narration; it shouldn't hide the player.
            if (isPlaying) return
            if (event.nativeEvent.direction !== "down") return

            setMiniPlayerHidden(true)
          }}
          onDoubleTouch={(event) => {
            // A double tap asks for the narration to move: that's the reader
            // coming back to the player, so bring it back with it.
            setMiniPlayerHidden(false)
            dispatch(
              bookDoubleTapped({
                bookUuid: book.uuid,
                locator: event.nativeEvent,
                timestamp: Date.now(),
              }),
            )
          }}
          onSelection={(event) => {
            if ("cleared" in event.nativeEvent) {
              setMenuAnchor(null)
              setSelection(null)
              setActiveHighlight(null)
              return
            }

            const next = event.nativeEvent
            setSelection(next)
            setMenuAnchor((previous) => previous ?? { x: next.x, y: next.y })
            // Selecting inside a highlight edits it. Once one is being edited it
            // stays the one being edited, even when the handles are dragged past
            // its edges - that is what moving a highlight looks like.
            setActiveHighlight(
              (previous) => previous ?? next.enclosingHighlight ?? null,
            )
          }}
          onShowFootnote={(event) => {
            dispatch(
              bookshelfSlice.actions.footnoteOpened({
                content: event.nativeEvent.content,
              }),
            )
          }}
          isPlaying={isPlaying}
        />
      </View>
      <View
        // box-none so taps in the player's band reach the text underneath once
        // the player is hidden; the player itself stops accepting them then.
        pointerEvents="box-none"
        className="ios:bottom-0 absolute right-0 left-0 z-3"
      >
        <MiniPlayer hidden={miniPlayerHidden} book={book} format={format} />
      </View>
    </View>
  )
}
