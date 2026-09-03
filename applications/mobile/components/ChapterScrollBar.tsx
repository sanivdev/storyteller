import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Animated, Easing, PanResponder, View } from "react-native"

import { useColorTheme } from "@/hooks/useColorTheme"

/**
 * Width of the strip the bar lives in, hugging the right edge.
 *
 * Narrow on purpose. The right 20% of the screen turns the chapter when the
 * page is at its end, and that tap keeps precedence: the strip takes no
 * touches at all and only the thumb inside it does, so everything else there
 * still reaches the page.
 */
const STRIP_WIDTH = 28
/** How far the thumb's own right edge sits from the screen's. */
const EDGE_GAP = 5
const THUMB_WIDTH = 4
const THUMB_WIDTH_DRAGGING = 7
/**
 * Shortest the thumb may get. A long chapter would otherwise size it down to a
 * few points - too small to see, and far too small to catch.
 */
const MIN_THUMB = 44
/** Vertical slop around the thumb, so catching it needs no precision. */
const GRAB_SLOP = 14
/** How long the bar stays after the last scroll of the reader's own. */
const IDLE_HIDE_MS = 1100
const FADE_IN_MS = 110
const FADE_OUT_MS = 320

export type ChapterScrollProgress = {
  scrollTop: number
  maxScrollTop: number
  readableHeight: number
  user: boolean
  /** A new chapter: what the bar knows of the old one no longer holds. */
  reset?: boolean
}

export type ChapterScrollBarHandle = {
  /**
   * A scroll report from the page. Called many times a second, so it moves an
   * `Animated.Value` and only ever sets state when the chapter's own
   * dimensions change: a scroll costs no React render.
   */
  report: (progress: ChapterScrollProgress) => void
}

type Props = {
  /**
   * Hands the parent the handle its scroll reports go through, and null on
   * unmount. A callback rather than a ref: a component may not write to a ref
   * its parent owns.
   */
  onHandle: (handle: ChapterScrollBarHandle | null) => void
  /** Height of the glass bar at the top: the text passes behind it. */
  topInset: number
  /** Height of the band at the bottom where the text fades into the page. */
  bottomInset: number
  /** Scrolls the chapter to a proportion of its length. */
  onScrub: (progression: number) => void
}

/**
 * A scroll bar for the chapter on screen, on the right edge, shown only while
 * the reader is the one scrolling.
 *
 * Deliberately not a book-wide progress bar: a chapter is the unit the page can
 * actually scroll through, and the only one a drag can land in.
 *
 * The narration scrolls the page too, and those reports move the thumb without
 * revealing the bar - otherwise it would flash on every recentering, and it
 * would be pointing at the wrong place the next time the reader saw it.
 */
export function ChapterScrollBar({
  onHandle,
  topInset,
  bottomInset,
  onScrub,
}: Props) {
  const { foreground } = useColorTheme()

  const opacity = useRef(new Animated.Value(0)).current
  const thumbTop = useRef(new Animated.Value(0)).current
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [trackHeight, setTrackHeight] = useState(0)
  // Only the chapter's dimensions live in state. The position does not: it
  // changes on every frame of a scroll, and nothing about the tree depends on
  // it.
  const [metrics, setMetrics] = useState({
    maxScrollTop: 0,
    readableHeight: 1,
  })
  const [dragging, setDragging] = useState(false)

  // Everything the gesture handlers and the report callback need to read, none
  // of which they can take from the render that created them.
  const latest = useRef({
    scrollTop: 0,
    maxScrollTop: 0,
    trackHeight: 0,
    thumbHeight: MIN_THUMB,
  })
  const draggingRef = useRef(false)
  /** Where the thumb was when the finger landed on it. */
  const dragStart = useRef(0)

  const thumbHeight = useMemo(() => {
    const content = metrics.maxScrollTop + metrics.readableHeight
    if (trackHeight <= 0 || content <= 0) return MIN_THUMB
    const proportional = trackHeight * (metrics.readableHeight / content)
    return Math.max(MIN_THUMB, Math.min(trackHeight, Math.round(proportional)))
  }, [metrics, trackHeight])

  useEffect(() => {
    latest.current.thumbHeight = thumbHeight
  }, [thumbHeight])

  // A chapter that fits on one screen has nothing to scroll and no thumb to
  // show. Both its boundaries are true at once, which is precisely where the
  // side taps have to be left alone.
  const scrollable = metrics.maxScrollTop > 1

  const show = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = null
    Animated.timing(opacity, {
      toValue: 1,
      duration: FADE_IN_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start()
  }, [opacity])

  const hideAfterIdle = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => {
      hideTimer.current = null
      if (draggingRef.current) return
      Animated.timing(opacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start()
    }, IDLE_HIDE_MS)
  }, [opacity])

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    },
    [],
  )

  const report = useCallback(
    (progress: ChapterScrollProgress) => {
      // A chapter of its own is what the bar measures, so a new one voids
      // everything it holds - position and thumb height both. It goes away at
      // once, without a fade, and with no dimensions there is no thumb to draw:
      // it comes back on the reader's first scroll, which is also the first
      // true measurement of the chapter now on screen.
      if (progress.reset) {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = null
        opacity.stopAnimation()
        opacity.setValue(0)
        thumbTop.setValue(0)
        latest.current.scrollTop = 0
        latest.current.maxScrollTop = 0
        latest.current.thumbHeight = MIN_THUMB
        setMetrics({ maxScrollTop: 0, readableHeight: 1 })
        return
      }

      latest.current.scrollTop = progress.scrollTop
      latest.current.maxScrollTop = progress.maxScrollTop

      setMetrics((current) =>
        Math.abs(current.maxScrollTop - progress.maxScrollTop) < 1 &&
        Math.abs(current.readableHeight - progress.readableHeight) < 1
          ? current
          : {
              maxScrollTop: progress.maxScrollTop,
              readableHeight: Math.max(1, progress.readableHeight),
            },
      )

      // While the finger holds the thumb, the finger says where it is. The
      // reports the scrubbing itself provokes would only fight it.
      if (!draggingRef.current) {
        const room = Math.max(
          0,
          latest.current.trackHeight - latest.current.thumbHeight,
        )
        const ratio =
          progress.maxScrollTop > 0
            ? progress.scrollTop / progress.maxScrollTop
            : 0
        thumbTop.setValue(Math.max(0, Math.min(1, ratio)) * room)
      }

      // The reader's own scrolling is the one thing that may reveal the bar.
      if (progress.user && progress.maxScrollTop > 1) {
        show()
        hideAfterIdle()
      }
    },
    [hideAfterIdle, opacity, show, thumbTop],
  )

  useEffect(() => {
    onHandle({ report })
    return () => {
      onHandle(null)
    }
  }, [onHandle, report])

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          draggingRef.current = true
          setDragging(true)
          // The drag is measured from where the thumb was when it was caught.
          // Reading the live position on every move instead would compound it
          // with the scrolling the drag itself causes, and the thumb would race
          // away from the finger.
          const room = Math.max(
            0,
            latest.current.trackHeight - latest.current.thumbHeight,
          )
          const ratio =
            latest.current.maxScrollTop > 0
              ? latest.current.scrollTop / latest.current.maxScrollTop
              : 0
          dragStart.current = Math.max(0, Math.min(1, ratio)) * room
          show()
        },
        onPanResponderMove: (_event, gesture) => {
          const room = Math.max(
            0,
            latest.current.trackHeight - latest.current.thumbHeight,
          )
          if (room <= 0) return
          const next = Math.max(
            0,
            Math.min(room, dragStart.current + gesture.dy),
          )
          // The finger leads and the page follows: the thumb is placed here
          // rather than waiting for the scroll report to come back, so it never
          // lags behind the drag.
          thumbTop.setValue(next)
          onScrub(next / room)
        },
        onPanResponderRelease: () => {
          draggingRef.current = false
          setDragging(false)
          hideAfterIdle()
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false
          setDragging(false)
          hideAfterIdle()
        },
      }),
    [hideAfterIdle, onScrub, show, thumbTop],
  )

  return (
    <View
      // The strip paints nothing of its own and must not take touches: a side
      // tap at the end of a chapter still has to reach the page. Only the thumb
      // inside it is grabbable.
      pointerEvents="box-none"
      onLayout={(event) => {
        latest.current.trackHeight = event.nativeEvent.layout.height
        setTrackHeight(event.nativeEvent.layout.height)
      }}
      style={{
        position: "absolute",
        zIndex: 4,
        top: topInset,
        bottom: bottomInset,
        right: 0,
        width: STRIP_WIDTH,
      }}
    >
      {scrollable && (
        <Animated.View
          {...panResponder.panHandlers}
          hitSlop={{
            top: GRAB_SLOP,
            bottom: GRAB_SLOP,
            left: STRIP_WIDTH - THUMB_WIDTH_DRAGGING - EDGE_GAP,
            right: EDGE_GAP,
          }}
          style={{
            position: "absolute",
            right: EDGE_GAP,
            width: dragging ? THUMB_WIDTH_DRAGGING : THUMB_WIDTH,
            height: thumbHeight,
            borderRadius: THUMB_WIDTH_DRAGGING / 2,
            backgroundColor: foreground,
            opacity: Animated.multiply(opacity, dragging ? 0.5 : 0.3),
            transform: [{ translateY: thumbTop }],
          }}
        />
      )}
    </View>
  )
}
