import { type PayloadAction, createSlice, isAnyOf } from "@reduxjs/toolkit"

import { logger } from "@/logger"
import {
  type ExactReadingPosition,
  type ReadiumLocator,
  type StorytellerTrack,
} from "@/modules/readium/src/Readium.types"
import {
  clearReturnPosition,
  navItemPressed,
  returnToPreviousPosition,
} from "@/store/actions"
import { localApi } from "@/store/localApi"
import { type UUID } from "@/uuid"

export type ReturnToPosition = {
  locator: ReadiumLocator
}

export type BookshelfState = {
  currentlyPlayingBookUuid: UUID | null
  currentlyPlayingFormat: "readaloud" | "ebook" | "audiobook" | null
  playbackSpeedContext: "listening" | "reading"
  isAudioLoading: boolean
  tracks: StorytellerTrack[]
  position: number
  isPlaying: boolean
  currentTrack: StorytellerTrack | null
  currentTrackIndex: number
  currentSearchQuery: string | null
  returnToPositions: Record<UUID, ReturnToPosition>
  footnoteContent: string | null
  /// Frozen snapshot of the text the reader had in front of them, taken when the
  /// reading settings open so the preview can restyle it live.
  settingsPreviewPassage: string | null
  /// A highlight the reader picked out of the list. Navigating to its locator
  /// only brings the right part of the book on screen; the reader still has to
  /// find the words. The reader component takes it from here and scrolls the
  /// highlight itself into view, once the chapter holding it is drawn.
  pendingHighlightScroll: { bookUuid: UUID; highlightUuid: UUID } | null
  /// A search result the reader tapped. Its words are marked in blue and
  /// brought to the height a narrated sentence lands at, the same way a
  /// highlight picked out of the list is - Readium's own navigation would leave
  /// them at the top edge, under the toolbar. The timestamp is there so tapping
  /// the same result twice asks again.
  pendingSearchMark: {
    bookUuid: UUID
    locator: ReadiumLocator
    timestamp: number
  } | null
  /// The last place the reader asked to be taken to from a sheet - a chapter in
  /// the table of contents, a search result. The narration stops recentering
  /// the text for a few seconds after the reader scrolls, and that pause also
  /// holds back chapter changes; an explicit request has to go through it. The
  /// href travels with it because the narration keeps sending locators of its
  /// own meanwhile, and only the one the reader picked may move the page.
  readerNavigationRequest: { href: string; timestamp: number } | null
  /// Where the reader is looking while the narration plays somewhere else. The
  /// native view only reports a locator during playback when the narrated
  /// sentence has left the screen, so a value here means the reader has walked
  /// away from the audio. Pausing then keeps their place instead of dragging
  /// them back to the narration.
  readerLocatorWhilePlaying: { bookUuid: UUID; locator: ReadiumLocator } | null
  /// Set as soon as the reader scrolls with their own finger while the audio
  /// plays. Only real gestures reach us - the native side filters out the
  /// scrolling it does itself to follow the narration - so this means the
  /// reader has taken over. Pausing then must not save the audio's position:
  /// that would be handed back to the open reader as a place to restore.
  readerScrolledWhilePlaying: boolean
  /// Where each open book's page actually sat on screen, kept as the reader
  /// moves through it. The saved locator only names an element, and putting
  /// that element back at the narration's anchor - a third of the way down -
  /// walks the reader backwards every time the reader view is rebuilt, which
  /// is what leaving for the library and coming back does. This says where on
  /// the screen the element was, so it can go back exactly there.
  exactReadingPositions: Record<UUID, ExactReadingPosition>
}

const initialState: BookshelfState = {
  currentlyPlayingBookUuid: null,
  currentlyPlayingFormat: null,
  playbackSpeedContext: "listening",
  isAudioLoading: false,
  tracks: [],
  position: 0,
  isPlaying: false,
  currentTrack: null,
  currentTrackIndex: 0,
  currentSearchQuery: null,
  returnToPositions: {},
  footnoteContent: null,
  settingsPreviewPassage: null,
  pendingHighlightScroll: null,
  pendingSearchMark: null,
  readerNavigationRequest: null,
  readerLocatorWhilePlaying: null,
  readerScrolledWhilePlaying: false,
  exactReadingPositions: {},
}

export const bookshelfSlice = createSlice({
  name: "bookshelf",
  initialState,
  reducers: {
    highlightScrollCompleted(state) {
      state.pendingHighlightScroll = null
    },
    searchMarkCompleted(state) {
      state.pendingSearchMark = null
    },
    readerExactPositionObserved(
      state,
      action: PayloadAction<{ bookUuid: UUID; position: ExactReadingPosition }>,
    ) {
      const { bookUuid, position } = action.payload
      state.exactReadingPositions[bookUuid] = position
    },
    bookOpened(
      state,
      action: PayloadAction<{
        bookUuid: UUID
        format: "readaloud" | "ebook" | "audiobook"
      }>,
    ) {
      const { bookUuid, format } = action.payload

      const openingSameBookFormat =
        state.currentlyPlayingBookUuid === bookUuid &&
        state.currentlyPlayingFormat === format

      state.isAudioLoading = !openingSameBookFormat
      state.currentlyPlayingBookUuid = bookUuid
      state.currentlyPlayingFormat = format

      if (!openingSameBookFormat) {
        state.tracks = []
        state.position = 0
        state.currentTrack = null
        state.currentTrackIndex = 0
      }
    },
    playerQueued(state, action: PayloadAction<{ tracks: StorytellerTrack[] }>) {
      const hasTracksFromAnotherBook = action.payload.tracks.some(
        (track) => track.bookUuid !== state.currentlyPlayingBookUuid,
      )
      if (hasTracksFromAnotherBook) {
        logger.debug(
          `playerQueued: ignoring tracks for a different book while ${state.currentlyPlayingBookUuid ?? "none"} is open`,
        )
        return
      }

      state.isAudioLoading = false
      state.tracks = action.payload.tracks
    },
    playbackSpeedContextChanged(
      state,
      action: PayloadAction<{ context: "listening" | "reading" }>,
    ) {
      state.playbackSpeedContext = action.payload.context
    },
    audioPositionChanged(state, action: PayloadAction<{ position: number }>) {
      state.position = action.payload.position
    },
    audioTrackChanged(
      state,
      action: PayloadAction<{
        track: StorytellerTrack
        position: number
        index: number
      }>,
    ) {
      if (action.payload.track.bookUuid !== state.currentlyPlayingBookUuid) {
        logger.debug(
          `audioTrackChanged: ignoring track for ${action.payload.track.bookUuid} while ${state.currentlyPlayingBookUuid ?? "none"} is open`,
        )
        return
      }

      const trackFromState = state.tracks[action.payload.index]
      if (!trackFromState) {
        logger.debug(
          `audioTrackChanged: index ${action.payload.index} out of bounds (${state.tracks.length} tracks)`,
        )
      }
      state.currentTrack = trackFromState ?? action.payload.track
      state.position = action.payload.position
      state.currentTrackIndex = action.payload.index
    },
    isPlayingChanged(state, action: PayloadAction<{ isPlaying: boolean }>) {
      state.isPlaying = action.payload.isPlaying
      // Playing again hands the lead back to the narration.
      if (action.payload.isPlaying) {
        state.readerLocatorWhilePlaying = null
        state.readerScrolledWhilePlaying = false
      }
    },
    readerLocatorObservedWhilePlaying(
      state,
      action: PayloadAction<{ bookUuid: UUID; locator: ReadiumLocator }>,
    ) {
      state.readerLocatorWhilePlaying = action.payload
    },
    readerScrolledWhilePlaying(state) {
      state.readerScrolledWhilePlaying = true
    },
    readerLocatorForgotten(state) {
      state.readerLocatorWhilePlaying = null
      state.readerScrolledWhilePlaying = false
    },
    bookDeleted(state, action: PayloadAction<{ bookUuid: UUID }>) {
      const { bookUuid } = action.payload

      if (state.currentlyPlayingBookUuid === bookUuid) {
        state.currentlyPlayingBookUuid = null
        state.currentlyPlayingFormat = null
        state.playbackSpeedContext = "listening"
        state.isAudioLoading = false
        state.tracks = []
        state.position = 0
        state.isPlaying = false
        state.currentTrack = null
        state.currentTrackIndex = 0
      }

      // Clean up return position for deleted book
      delete state.returnToPositions[bookUuid]
    },
    miniPlayerWidgetSwiped(state) {
      state.isAudioLoading = false
      state.tracks = []
      state.position = 0
      state.isPlaying = false
      state.currentlyPlayingBookUuid = null
      state.currentlyPlayingFormat = null
      state.playbackSpeedContext = "listening"
      state.currentTrack = null
      state.currentTrackIndex = 0
    },
    searchQueryChanged(state, action: PayloadAction<{ query: string }>) {
      state.currentSearchQuery = action.payload.query
    },
    footnoteOpened(state, action: PayloadAction<{ content: string }>) {
      state.footnoteContent = action.payload.content
    },
    footnoteClosed(state) {
      state.footnoteContent = null
    },
    settingsPreviewPassageChanged(
      state,
      action: PayloadAction<{ passage: string | null }>,
    ) {
      state.settingsPreviewPassage = action.payload.passage
    },
  },
  extraReducers: (builder) => {
    builder.addMatcher(
      localApi.endpoints.deleteBook.matchFulfilled,
      (state, action) => {
        if (
          state.currentlyPlayingBookUuid ===
          action.meta.arg.originalArgs.bookUuid
        ) {
          state.isAudioLoading = false
          state.currentlyPlayingBookUuid = null
          state.currentlyPlayingFormat = null
          state.playbackSpeedContext = "listening"
          state.tracks = []
          state.position = 0
          state.isPlaying = false
          state.currentTrack = null
          state.currentTrackIndex = 0
        }
      },
    )
    builder.addMatcher(isAnyOf(navItemPressed), (state, action) => {
      const { bookUuid, currentLocator, highlightUuid, searchResult } =
        action.payload

      state.pendingHighlightScroll = highlightUuid
        ? { bookUuid, highlightUuid }
        : null
      state.pendingSearchMark = searchResult
        ? {
            bookUuid,
            locator: action.payload.locator,
            timestamp: action.payload.timestamp,
          }
        : null
      state.readerNavigationRequest = {
        href: action.payload.locator.href,
        timestamp: action.payload.timestamp,
      }

      if (!currentLocator) return
      state.returnToPositions[bookUuid] = { locator: currentLocator }
    })
    builder.addMatcher(
      isAnyOf(clearReturnPosition, returnToPreviousPosition),
      (state, action) => {
        const { bookUuid } = action.payload
        delete state.returnToPositions[bookUuid]
      },
    )
  },
})
