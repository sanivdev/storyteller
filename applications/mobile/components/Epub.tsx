import deepmerge from "deepmerge"
import Constants from "expo-constants"
import { useKeepAwake } from "expo-keep-awake"
import { Tabs, useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { TouchableOpacity, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { type BookWithRelations } from "@/database/books"
import { defaultPreferences } from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { logger } from "@/logger"
import { EPUBView } from "@/modules/readium"
import {
  type EPUBViewRef,
  type ExactReadingPosition,
  type HighlightSpan,
  type ReadiumLocator,
  type TextSelection,
} from "@/modules/readium/src/Readium.types"
import {
  bookDoubleTapped,
  bookLocatorChanged,
  sentencePlayRequested,
} from "@/store/actions"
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
import {
  ChapterScrollBar,
  type ChapterScrollBarHandle,
} from "./ChapterScrollBar"
import { LoadingView } from "./LoadingView"
import { PlayFromHereButton } from "./PlayFromHereButton"
import { PlayerControls, playerControlsBandHeight } from "./PlayerControls"
import { SelectionMenu } from "./SelectionMenu"
import { Toolbar } from "./Toolbar"
import { Group } from "./ui/Group"
import { GlassBar } from "./ui/glass"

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
  const insets = useSafeAreaInsets()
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

  // The sentence a single tap is offering to start the audio on. The native
  // side owns the offer - it marks the sentence, and it holds the narration
  // still while it stands - so this only mirrors it to put the button up.
  const [playFromHere, setPlayFromHere] = useState<ReadiumLocator | null>(null)
  const [toolbarHeight, setToolbarHeight] = useState(0)

  const dispatch = useAppDispatch()

  const epubViewRef = useRef<EPUBViewRef | null>(null)
  const scrollBarRef = useRef<ChapterScrollBarHandle | null>(null)

  const holdScrollBar = useCallback((handle: ChapterScrollBarHandle | null) => {
    scrollBarRef.current = handle
  }, [])

  const scrubChapter = useCallback((progression: number) => {
    void epubViewRef.current?.setChapterProgression(progression)
  }, [])

  const isPlaying = useAppSelector(getIsPlaying)

  const pendingHighlightScroll = useAppSelector(
    (state) => state.bookshelf.pendingHighlightScroll,
  )

  // The narration stops moving the page for a few seconds after the reader
  // scrolls, chapter changes included. A chapter picked in the table of
  // contents, or a search result, has to go through that pause - and start a
  // new one, or the next sentence would take the reader straight back out of
  // the chapter they just chose.
  const readerNavigationRequest = useAppSelector(
    (state) => state.bookshelf.readerNavigationRequest,
  )

  useEffect(() => {
    if (!readerNavigationRequest) return
    void epubViewRef.current?.noteReaderNavigationRequest(
      readerNavigationRequest.href,
    )
  }, [readerNavigationRequest])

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

  // A search result tapped in the sheet is marked in blue and brought to the
  // same height as a highlight picked out of the list. The mark can only be
  // measured once the chapter holding it is laid out, so keep asking - the same
  // way, and for the same reason, as the highlight above.
  const pendingSearchMark = useAppSelector(
    (state) => state.bookshelf.pendingSearchMark,
  )

  useEffect(() => {
    if (!pendingSearchMark) return
    if (pendingSearchMark.bookUuid !== book.uuid) return

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | null = null

    async function attempt(attemptsLeft: number) {
      if (cancelled) return

      let scrolled = false
      try {
        await epubViewRef.current?.showSearchResult(pendingSearchMark!.locator)
        scrolled =
          (await epubViewRef.current?.scrollSearchResultIntoView()) ?? false
      } catch {
        // The reader can go away while we are still asking - the book closed,
        // the view rebuilt - and there is nothing left to mark.
        dispatch(bookshelfSlice.actions.searchMarkCompleted())
        return
      }
      if (cancelled) return

      if (scrolled || attemptsLeft === 0) {
        dispatch(bookshelfSlice.actions.searchMarkCompleted())
        return
      }

      timeout = setTimeout(() => void attempt(attemptsLeft - 1), 250)
    }

    void attempt(20)

    return () => {
      cancelled = true
      if (timeout) clearTimeout(timeout)
    }
  }, [pendingSearchMark, book.uuid, dispatch])

  // Leaving for the library tears this reader down, and coming back rebuilds it
  // from the saved locator - which only names an element, and lands it a third
  // of the way down the screen where the narration wants it. So keep track of
  // where the page really sits, and put it back there.
  const savedExactPosition = useAppSelector(
    (state) => state.bookshelf.exactReadingPositions[book.uuid],
  )

  // Restoring happens once, at mount, against the values as they were then: the
  // saved position goes on changing underneath us as we record new ones.
  const positionToRestore = useRef(savedExactPosition)
  const openedAtHref = useRef(locator.href)
  const openedWhilePlaying = useRef(isPlaying)
  const restoreDone = useRef(false)
  const readerTookOver = useRef(false)

  useEffect(() => {
    const target = positionToRestore.current

    // Nothing to put back; a position from another chapter would land the
    // reader anywhere. And while the narration plays it decides where the page
    // sits - the audio kept going while we were away, so anything saved before
    // we left is already stale.
    if (
      !target ||
      openedWhilePlaying.current ||
      target.href !== openedAtHref.current
    ) {
      restoreDone.current = true
      return
    }

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | null = null

    async function attempt(attemptsLeft: number, restoresLeft: number) {
      if (cancelled || readerTookOver.current) {
        restoreDone.current = true
        return
      }

      let restored = false
      try {
        restored =
          (await epubViewRef.current?.restoreExactPosition(
            JSON.stringify(target),
          )) ?? false
      } catch {
        // Called this early, the native view often isn't attached yet, and the
        // bridge rejects the call while it decodes the view argument. That is
        // the same "not ready yet" a false return means, so wait and ask again
        // rather than give up on the first try.
        restored = false
      }
      if (cancelled) return

      // A failure means the chapter isn't drawn yet - wait and ask again.
      // A success can still be undone a moment later, because Readium restores
      // its own position when the chapter relayouts, so put it back a few more
      // times before leaving the page alone.
      const nextAttempts = restored ? attemptsLeft : attemptsLeft - 1
      const nextRestores = restored ? restoresLeft - 1 : restoresLeft

      if (nextAttempts <= 0 || nextRestores <= 0) {
        restoreDone.current = true
        return
      }

      timeout = setTimeout(
        () => void attempt(nextAttempts, nextRestores),
        restored ? 300 : 250,
      )
    }

    void attempt(20, 4)

    return () => {
      cancelled = true
      if (timeout) clearTimeout(timeout)
    }
  }, [])

  // Measuring costs a round trip to the web view, so it waits for the page to
  // settle rather than following every scroll event.
  const captureTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  const captureExactPosition = useCallback(() => {
    // Before the restore lands, what is on screen is the position we are about
    // to correct: recording it would overwrite the one we came back for.
    if (!restoreDone.current) return

    if (captureTimeout.current) clearTimeout(captureTimeout.current)
    captureTimeout.current = setTimeout(() => {
      captureTimeout.current = null

      void (async () => {
        let json: string | null = null
        try {
          json = (await epubViewRef.current?.getExactPosition()) ?? null
        } catch {
          return
        }
        if (!json) return

        dispatch(
          bookshelfSlice.actions.readerExactPositionObserved({
            bookUuid: book.uuid,
            position: JSON.parse(json) as ExactReadingPosition,
          }),
        )
      })()
    }, 300)
  }, [book.uuid, dispatch])

  useEffect(
    () => () => {
      if (captureTimeout.current) clearTimeout(captureTimeout.current)
    },
    [],
  )

  // The page also moves without the reader touching it: the narration walking
  // forward, a double tap, a chapter turn. All of those change the locator.
  useEffect(() => {
    captureExactPosition()
  }, [locator, captureExactPosition])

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
      <View
        className="absolute right-0 left-0 z-3"
        onLayout={(event) => {
          setToolbarHeight(event.nativeEvent.layout.height)
        }}
      >
        {/* Liquid Glass, as on the library screen. Its measured height feeds
            `toolbarInset`, which is the scroll stop - nothing scrolls above the
            start of the chapter.

            It does blur the book text passing under it. An earlier comment here
            claimed the opposite - that Liquid Glass cannot sample a WKWebView
            because WebKit renders out of process. That reasoning is wrong: the
            web process output is composited back into the app's layers, and the
            material reads it. The glass looked inert only because the `marginTop`
            prop name was read by Yoga as a real layout margin, so the WebView
            started right below the bar and there was nothing behind it to blur.
            See the 2026-09-02 evening session in STORYTELLER_HANDOFF.md.

            A GlassBar rather than a GlassSurface: pressing one of its buttons
            lights the bar up around that button, which is what UIKit does
            inside its own bars. `overflow: hidden` matters here - it is what
            keeps the glow inside the rounded bottom corners. */}
        <GlassBar
          style={{
            borderBottomLeftRadius: 28,
            borderBottomRightRadius: 28,
            overflow: "hidden",
          }}
        >
          <Group
            className="px-sticky flex-row items-center justify-between pb-2"
            style={{
              paddingTop: Constants.statusBarHeight,
            }}
          >
            <BackButton />
            <Toolbar mode="text" />
          </Group>
        </GlassBar>
      </View>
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
          narrationRecenterDelay={
            preferences?.narrationRecenterDelay ??
            defaultPreferences.narrationRecenterDelay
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
          pageInsetLeft={preferences?.layout.marginLeft}
          pageInsetRight={preferences?.layout.marginRight}
          toolbarInset={Math.round(toolbarHeight)}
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
          onDebug={(event) => {
            // Only fires for a chapter whose injected script died partway: no
            // paragraph spacing, no margins, no end-of-chapter space, and
            // nothing on screen that says why.
            logger.error(
              `[readium spread broken: ${event.nativeEvent.tag}] ${event.nativeEvent.report}`,
            )
          }}
          onScroll={() => {
            // Only real gestures get here - the native side filters out the
            // scrolling it does to follow the narration - so this is the reader
            // taking over from the audio. Pausing has to leave them where they
            // are rather than save the narration's place over theirs.
            if (isPlaying) {
              dispatch(bookshelfSlice.actions.readerScrolledWhilePlaying())
            }
            // The reader moving the page themselves outranks anything we were
            // still putting back, and gives us a new place to remember.
            readerTookOver.current = true
            captureExactPosition()
          }}
          onScrollProgress={(event) => {
            // Handed straight to the bar rather than kept in state: this fires
            // many times a second, and nothing else on this screen has any use
            // for it.
            scrollBarRef.current?.report(event.nativeEvent)
          }}
          onSentenceTap={(event) => {
            const payload = event.nativeEvent
            setPlayFromHere("cleared" in payload ? null : payload.locator)
          }}
          onDoubleTouch={(event) => {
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
      {/* Kept clear of the top bar the text passes behind, and of the band at
          the bottom where it fades out - an ebook has no controls down there,
          only the safe area. */}
      <ChapterScrollBar
        onHandle={holdScrollBar}
        topInset={Math.round(toolbarHeight) + 8}
        bottomInset={
          format === "ebook"
            ? Math.max(insets.bottom, 12) + 8
            : playerControlsBandHeight(insets.bottom)
        }
        onScrub={scrubChapter}
      />
      {/* An ebook has no audio, so it has nothing to control. */}
      {format !== "ebook" && (
        <>
          {playFromHere && (
            <PlayFromHereButton
              onPress={() => {
                dispatch(
                  sentencePlayRequested({
                    bookUuid: book.uuid,
                    locator: playFromHere,
                    timestamp: Date.now(),
                  }),
                )
                // The native side drops the mark on its own once the position
                // lands on that sentence, but the button belongs to the press
                // that just happened.
                setPlayFromHere(null)
                void epubViewRef.current?.clearPendingPlay()
              }}
            />
          )}
          <PlayerControls />
        </>
      )}
    </View>
  )
}
