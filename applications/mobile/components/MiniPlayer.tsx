import { RotateCcw, RotateCw } from "lucide-react-native"
import { useMemo, useRef } from "react"
import { TouchableOpacity, View } from "react-native"

import { type BookWithRelations } from "@/database/books"
import { defaultPreferences } from "@/database/preferencesTypes"
import { cn } from "@/lib/utils"
import { getHrefChapterTitle, positionToPageCount } from "@/links"
import { Storyteller } from "@/modules/readium"
import {
  bookDetailPressed,
  miniPlayerSliderChapterPositionChanged,
  playerPositionSeeked,
  playerTotalPositionSeeked,
} from "@/store/actions"
import { useAppDispatch, useAppSelector } from "@/store/appState"
import {
  useGetBookPositionsQuery,
  useGetBookPreferencesQuery,
  useGetGlobalPreferencesQuery,
} from "@/store/localApi"
import {
  formatTimeHuman,
  getBookDuration,
  getBookPosition,
  getCurrentTrackDuration,
  getCurrentTrackIndex,
  getPlaybackRate,
  getPosition,
  getTrackCount,
} from "@/store/selectors/bookshelfSelectors"

import { AudiobookCover } from "./AudiobookCover"
import { EbookCover } from "./EbookCover"
import { PlayPause } from "./PlayPause"
import { ProgressBar } from "./ProgressBar"
import { HideableView } from "./ui/HideableView"
import { Button } from "./ui/button"
import { Icon } from "./ui/icon"
import { Text } from "./ui/text"

type Props = {
  book: BookWithRelations
  format: "ebook" | "readaloud"
  hidden: boolean
}

export function MiniPlayer({ book, format, hidden }: Props) {
  const locator = book.position?.locator
  const { data: bookPrefs } = useGetBookPreferencesQuery({ uuid: book.uuid })
  const { data: globalPrefs } = useGetGlobalPreferencesQuery()
  // Global preferences load asynchronously; fall back to the defaults so the
  // buttons still skip a sensible amount on the very first render.
  const rewindSeconds =
    globalPrefs?.skipIntervals?.rewind ?? defaultPreferences.skipIntervals.rewind
  const forwardSeconds =
    globalPrefs?.skipIntervals?.forward ??
    defaultPreferences.skipIntervals.forward
  const position = useAppSelector(getPosition)
  const bookPosition = useAppSelector(getBookPosition)
  const bookDuration = useAppSelector(getBookDuration)
  const currentTrackIndex = useAppSelector(getCurrentTrackIndex)
  const trackCount = useAppSelector(getTrackCount)
  const trackDuration = useAppSelector(getCurrentTrackDuration)

  const rate = useAppSelector(getPlaybackRate)

  const trackPositionRef = useRef(position)
  trackPositionRef.current = position

  const dispatch = useAppDispatch()

  const manifest =
    format === "readaloud" ? book.readaloud?.epubManifest : book.ebook?.manifest
  const { data: positions } = useGetBookPositionsQuery({
    bookUuid: book.uuid,
    format,
  })

  const chapterTitle = useMemo(() => {
    if (!manifest?.toc) return null
    if (!locator?.href) return null

    return getHrefChapterTitle(locator.href, manifest.toc)
  }, [manifest?.toc, locator?.href])

  const chapterPositions = useMemo(() => {
    return (
      positions?.filter((position) => position.href === locator?.href) ?? []
    )
  }, [positions, locator?.href])

  const progress = useMemo(() => {
    if (bookPrefs?.detailView?.mode === "audio") {
      if (bookPrefs?.detailView?.scope === "book") {
        return bookPosition
      }
      return position
    }
    if (bookPrefs?.detailView?.scope === "book") {
      const position =
        locator?.locations?.position ??
        positions?.findIndex(
          (position) =>
            (position.locations?.totalProgression ?? 0) >=
            (locator?.locations?.totalProgression ?? 0),
        ) ??
        0

      return position === -1 ? positions?.length ?? 1 : position + 1
    }
    const chapterPosition =
      chapterPositions.findIndex(
        (position) =>
          (position.locations?.progression ?? 0) >=
          (locator?.locations?.progression ?? 0),
      ) ?? 0

    return chapterPosition === -1
      ? chapterPositions.length ?? 1
      : chapterPosition + 1
  }, [
    positions,
    bookPrefs?.detailView?.mode,
    bookPrefs?.detailView?.scope,
    chapterPositions,
    locator?.locations?.position,
    locator?.locations?.progression,
    locator?.locations?.totalProgression,
    bookPosition,
    position,
  ])

  const { title, formattedProgress } = useMemo(() => {
    if (bookPrefs?.detailView?.mode === "audio") {
      if (bookPrefs.detailView.scope === "book") {
        return {
          title: book.title,
          formattedProgress: `${formatTimeHuman(bookDuration - progress, rate)} left`,
        }
      }
      return {
        title: `Track ${currentTrackIndex + 1} of ${trackCount}`,
        formattedProgress: `${formatTimeHuman(trackDuration - progress, rate)} left`,
      }
    }
    if (bookPrefs?.detailView?.scope === "book") {
      const position =
        locator?.locations?.position ??
        (positions?.findIndex(
          (position) =>
            (position.locations?.totalProgression ?? 0) >=
            (locator?.locations?.totalProgression ?? 0),
        ) ?? 0) + 1
      return {
        title: book.title,
        formattedProgress: `pg. ${positionToPageCount(position) || 1} / ${positionToPageCount(positions?.length ?? 0)}`,
      }
    }
    const chapterPosition = chapterPositions.findIndex(
      (position) =>
        (position.locations?.progression ?? 0) >=
        (locator?.locations?.progression ?? 0),
    )

    return {
      title: chapterTitle,
      formattedProgress: `pg. ${positionToPageCount(chapterPosition === -1 ? chapterPositions.length : chapterPosition + 1) || 1} / ${positionToPageCount(chapterPositions.length)}`,
    }
  }, [
    bookPrefs?.detailView?.mode,
    bookPrefs?.detailView?.scope,
    chapterPositions,
    chapterTitle,
    currentTrackIndex,
    trackCount,
    trackDuration,
    progress,
    rate,
    book.title,
    bookDuration,
    locator?.locations?.position,
    locator?.locations?.totalProgression,
    locator?.locations?.progression,
    positions,
  ])

  const progressStart = bookPrefs?.detailView?.mode === "audio" ? 0 : 1

  const progressEnd =
    bookPrefs?.detailView?.mode === "audio"
      ? bookPrefs?.detailView?.scope === "book"
        ? bookDuration
        : trackDuration
      : bookPrefs?.detailView?.scope === "book"
        ? positions?.length
        : chapterPositions.length

  return (
    bookPrefs && (
      <HideableView
        hidden={hidden}
        className="ios:pb-[max(calc(env(safe-area-inset-bottom)_-_--spacing(4)),--spacing(2))] bg-background border-t-foreground border-t px-3"
      >
        <View className="-mr-3 flex-row items-center gap-0">
          <ProgressBar
            accessibilityLabel="Mini player progress"
            className="grow"
            start={progressStart}
            stop={progressEnd ?? 0}
            progress={progress}
            onProgressChange={
              bookPrefs?.detailView?.scope === "book"
                ? undefined
                : (value) => {
                    if (bookPrefs?.detailView?.mode === "audio") {
                      if (bookPrefs?.detailView?.scope === "book") {
                        dispatch(playerTotalPositionSeeked({ progress: value }))
                      } else {
                        dispatch(playerPositionSeeked({ progress: value }))
                      }
                    } else {
                      const nextLocator = chapterPositions[value - 1]
                      if (nextLocator === undefined) return
                      dispatch(
                        miniPlayerSliderChapterPositionChanged({
                          bookUuid: book.uuid,
                          locator: nextLocator,
                          timestamp: Date.now(),
                        }),
                      )
                    }
                  }
            }
          />
          {format !== "ebook" && (
            <>
              <Button
                accessibilityLabel={`Rewind ${rewindSeconds} seconds`}
                variant="ghost"
                onPress={() => {
                  Storyteller.seekBy(-rewindSeconds)
                }}
              >
                <Icon as={RotateCcw} size={20} />
              </Button>
              <PlayPause automaticRewind={false} buttonSize="default" />
              <Button
                accessibilityLabel={`Forward ${forwardSeconds} seconds`}
                variant="ghost"
                onPress={() => {
                  Storyteller.seekBy(forwardSeconds)
                }}
              >
                <Icon as={RotateCw} size={20} />
              </Button>
            </>
          )}
        </View>

        <View className="flex-row items-center justify-between gap-3 pr-6 pl-3">
          <TouchableOpacity
            accessibilityLabel={`Open details for ${title}`}
            accessibilityRole="button"
            className="w-10 p-0"
            onPress={() => {
              dispatch(bookDetailPressed({ bookUuid: book.uuid, format }))
            }}
          >
            <View
              className={cn(
                "m-auto h-10 overflow-hidden rounded-sm",
                bookPrefs.detailView?.mode === "audio" ? "w-10" : "w-[26px]",
              )}
            >
              {bookPrefs.detailView?.mode === "audio" ? (
                <AudiobookCover book={book} />
              ) : (
                <EbookCover book={book} />
              )}
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityLabel={`Open details for ${title}`}
            accessibilityRole="button"
            className="flex-1 flex-col items-stretch"
            onPress={() => {
              dispatch(bookDetailPressed({ bookUuid: book.uuid, format }))
            }}
          >
            <Text
              maxFontSizeMultiplier={1.25}
              numberOfLines={1}
              className="text-sm"
            >
              {title}
            </Text>
            <View className="grow flex-row justify-between">
              <Text
                maxFontSizeMultiplier={1.25}
                numberOfLines={1}
                className="text-sm"
              >
                {formattedProgress}
              </Text>
              <Text maxFontSizeMultiplier={1.25} className="text-sm">
                {Math.round((locator?.locations?.totalProgression ?? 0) * 100)}%
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </HideableView>
    )
  )
}
