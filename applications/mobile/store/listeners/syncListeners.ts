import { isAnyOf } from "@reduxjs/toolkit"

import {
  Storyteller,
  buildAudiobookLocator,
  getClip,
  getFragment,
} from "@/modules/readium"
import {
  type ReadiumLocator,
  type StorytellerTrack,
} from "@/modules/readium/src/Readium.types"
import {
  bookDoubleTapped,
  bookLocatorChanged,
  miniPlayerSliderChapterPositionChanged,
  navItemPressed,
  nextTrackPressed,
  playerClipChanged,
  playerPositionSeeked,
  playerTotalPositionSeeked,
  playerTrackChanged,
  prevTrackPressed,
  returnToPreviousPosition,
  sentencePlayRequested,
  serverPositionUpdated,
} from "@/store/actions"
import { localApi } from "@/store/localApi"
import {
  getCurrentlyPlayingBookUuid,
  getCurrentlyPlayingFormat,
  getIsPlaying,
  getReaderLocatorWhilePlaying,
  getReaderScrolledWhilePlaying,
  getReturnToPosition,
} from "@/store/selectors/bookshelfSelectors"
import { bookshelfSlice } from "@/store/slices/bookshelfSlice"
import { type UUID } from "@/uuid"

import { startAppListening } from "./listenerMiddleware"

const matchReaderLocatorUpdate = isAnyOf(
  bookDoubleTapped,
  sentencePlayRequested,
  miniPlayerSliderChapterPositionChanged,
  bookLocatorChanged,
  serverPositionUpdated,
  navItemPressed,
  returnToPreviousPosition,
)

startAppListening({
  matcher: matchReaderLocatorUpdate,
  effect: async (action, listenerApi) => {
    let bookUuid: UUID
    let locator: ReadiumLocator
    let timestamp: number

    if (action.type === returnToPreviousPosition.type) {
      const { bookUuid: uuid, timestamp: ts } = action.payload as ReturnType<
        typeof returnToPreviousPosition
      >["payload"]
      bookUuid = uuid
      timestamp = ts
      const returnPos = getReturnToPosition(
        listenerApi.getOriginalState(),
        bookUuid,
      )
      if (!returnPos) return
      locator = returnPos.locator
    } else {
      ;({ bookUuid, locator, timestamp } = action.payload)
    }

    const updatePositionPromise = listenerApi.dispatch(
      localApi.endpoints.updatePosition.initiate(
        {
          bookUuid,
          locator,
          timestamp,
        },
        { track: false },
      ),
    )

    await updatePositionPromise.unwrap()

    const book = await listenerApi
      .dispatch(
        localApi.endpoints.getBook.initiate(
          { uuid: bookUuid },
          { subscribe: false },
        ),
      )
      .unwrap()

    if (!book) return

    const currentlyPlaying = getCurrentlyPlayingBookUuid(listenerApi.getState())
    if (bookUuid !== currentlyPlaying) return

    const format = getCurrentlyPlayingFormat(listenerApi.getState())
    if (!format) return

    let positions: ReadiumLocator[] | null = null
    if (format !== "audiobook") {
      positions = await listenerApi
        .dispatch(
          localApi.endpoints.getBookPositions.initiate(
            { bookUuid, format },
            { forceRefetch: false, subscribe: false },
          ),
        )
        .unwrap()
    }

    const clip = await getClip(book, format, locator, positions)

    if (!clip) return

    // The two gestures that ask for the audio to start where the reader is
    // looking: the double tap, and the button a single tap puts up.
    if (
      action.type === bookDoubleTapped.type ||
      action.type === sentencePlayRequested.type
    ) {
      await Storyteller.seekTo(clip.relativeUrl, clip.start + 0.01, true)
      await Storyteller.play(false)
    } else {
      await Storyteller.seekTo(clip.relativeUrl, clip.start, true)
    }
  },
})

const matchPlayerPositionUpdate = isAnyOf(
  playerTotalPositionSeeked,
  playerPositionSeeked,
  playerTrackChanged,
  nextTrackPressed,
  prevTrackPressed,
)

startAppListening({
  matcher: matchPlayerPositionUpdate,
  effect: async (action, listenerApi) => {
    listenerApi.unsubscribe()

    try {
      switch (action.type) {
        // case playerTotalPositionSeeked.type: {
        // const { progress } = action.payload

        // let skipTo = progress
        // let nextTrack = null

        // const tracks = await TrackPlayer.getQueue()

        // let acc = 0
        // for (let i = 0; i < tracks.length; i++) {
        //   const track = tracks[i]!
        //   acc += track.duration ?? 0
        //   if (acc > progress) break
        //   nextTrack = i
        //   skipTo -= track.duration ?? 0
        // }
        // if (nextTrack === null) return

        // await TrackPlayer.skip(nextTrack, skipTo)
        // break
        // }
        case playerPositionSeeked.type: {
          const { progress } = action.payload

          await Storyteller.skip(progress)
          break
        }
        case playerTrackChanged.type: {
          const { relativeUri, position } = action.payload
          await Storyteller.seekTo(relativeUri, position ?? 0)
          break
        }
        case nextTrackPressed.type: {
          await Storyteller.next()
          break
        }
        case prevTrackPressed.type: {
          await Storyteller.prev()
          break
        }
      }
    } finally {
      listenerApi.subscribe()
    }
  },
})

async function getLocatorFromTrackPosition(
  bookUuid: UUID,
  format: "ebook" | "readaloud" | "audiobook",
  track: StorytellerTrack,
  position: number,
): Promise<ReadiumLocator | undefined> {
  if (format !== "audiobook") {
    const fragment = await getFragment(bookUuid, track.relativeUri, position)
    return fragment?.locator
  }

  const tracks = await Storyteller.getTracks()
  return buildAudiobookLocator(tracks, track, position)
}

startAppListening({
  actionCreator: bookshelfSlice.actions.isPlayingChanged,
  effect: async (action, listenerApi) => {
    if (action.payload.isPlaying) return
    if (
      getIsPlaying(listenerApi.getOriginalState()) ===
      getIsPlaying(listenerApi.getState())
    )
      return

    listenerApi.unsubscribe()
    try {
      const currentTrack = await Storyteller.getCurrentTrack()
      if (!currentTrack) return

      const position = await Storyteller.getPosition()

      const currentBookUuid = getCurrentlyPlayingBookUuid(
        listenerApi.getState(),
      )
      if (!currentBookUuid) return

      const format = getCurrentlyPlayingFormat(listenerApi.getState())
      if (!format) return

      // The reader can be reading ahead of - or behind - the narration when they
      // hit pause. Saving the audio's locator then pushes it back onto the open
      // reader as a position to restore, which drags them back to the narrated
      // chapter. Their own spot wins: that is where they asked to stay.
      const readerLocator = getReaderLocatorWhilePlaying(listenerApi.getState())
      const readerTookOver = getReaderScrolledWhilePlaying(
        listenerApi.getState(),
      )
      // Without a locator of their own - the reader scrolled but the view never
      // reported where to - saving nothing at all still leaves them in place.
      // Their next scroll, now that the audio is paused, records the position
      // the usual way.
      if (readerTookOver && readerLocator?.bookUuid !== currentBookUuid) return

      const locator =
        readerLocator?.bookUuid === currentBookUuid
          ? readerLocator.locator
          : await getLocatorFromTrackPosition(
              currentBookUuid,
              format,
              currentTrack,
              position,
            )

      if (!locator) return

      const payload = {
        bookUuid: currentBookUuid,
        locator: locator,
        timestamp: Date.now(),
      }

      await listenerApi
        .dispatch(
          localApi.endpoints.updatePosition.initiate(payload, { track: false }),
        )
        .unwrap()
    } finally {
      listenerApi.subscribe()
    }
  },
})

startAppListening({
  actionCreator: playerClipChanged,
  effect: async (action, listenerApi) => {
    listenerApi.unsubscribe()
    try {
      const { clip } = action.payload
      const currentBookUuid = getCurrentlyPlayingBookUuid(
        listenerApi.getState(),
      )
      if (!currentBookUuid) return

      const locator = clip.locator
      // `ReadiumClip` says a locator is always there; the native side has been
      // known to send a clip without one. Saving `undefined` as the book's
      // position wipes it, which tears the whole reader down until the next
      // sentence arrives - so a clip we can't place is a clip we ignore.
      if (!locator) return

      const payload = {
        bookUuid: currentBookUuid,
        locator: locator,
        timestamp: Date.now(),
      }

      await listenerApi
        .dispatch(
          localApi.endpoints.updatePosition.initiate(payload, { track: false }),
        )
        .unwrap()
    } finally {
      listenerApi.subscribe()
    }
  },
})
