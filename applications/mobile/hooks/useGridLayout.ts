import { useWindowDimensions } from "react-native"

export const GRID_COLUMN_GAP = 16
export const GRID_ROW_GAP = 20
/** Smallest a cover may get before we drop a column. */
const MIN_ITEM_WIDTH = 150

/**
 * Splits the screen into as many columns as fit comfortably, never fewer than
 * two, and returns the exact item width that fills a row including gutters.
 */
export function useGridLayout(horizontalPadding: number) {
  const { width } = useWindowDimensions()

  const availableWidth = Math.max(0, width - horizontalPadding * 2)
  const columns = Math.max(
    2,
    Math.floor(
      (availableWidth + GRID_COLUMN_GAP) / (MIN_ITEM_WIDTH + GRID_COLUMN_GAP),
    ),
  )
  const itemWidth = Math.floor(
    (availableWidth - GRID_COLUMN_GAP * (columns - 1)) / columns,
  )

  return { columns, itemWidth }
}
