import { createSelector } from "@reduxjs/toolkit"

import { type RootState } from "@/store/appState"

export function getSleepTimerDeadline(state: RootState) {
  return state.sleepTimer.status === "running"
    ? state.sleepTimer.deadline
    : null
}

export function getLastSyncedNativeSleepTimerDeadline(state: RootState) {
  return state.sleepTimer.lastSyncedNativeDeadline
}

/** Get the running sleep timer deadline as a memoized Date object. */
export const getSleepTimer = createSelector(
  getSleepTimerDeadline,
  (deadline) => (deadline === null ? null : new Date(deadline)),
)

/**
 * Hold the screen on only while audio is playing, since nothing is touching the
 * screen then. Paused — or once the sleep timer has run out — the device is
 * left to its own idle timer, which every page turn resets anyway.
 */
export function getShouldKeepReaderAwake(state: RootState) {
  if (!state.bookshelf.isPlaying) return false

  return (
    state.sleepTimer.status === "off" || state.sleepTimer.status === "running"
  )
}
