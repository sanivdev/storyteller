import {
  HStack,
  Host,
  Picker,
  Spacer,
  Text as NativeText,
} from "@expo/ui/swift-ui"
import {
  font,
  foregroundStyle,
  lineLimit,
  pickerStyle,
  tag,
} from "@expo/ui/swift-ui/modifiers"

import { useColorTheme } from "@/hooks/useColorTheme"

/**
 * The intervals offered for the rewind and forward buttons, in seconds.
 */
const SKIP_INTERVALS = [2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300]

/**
 * The intervals offered for the Lock Screen buttons, in seconds.
 *
 * Shorter than `SKIP_INTERVALS` on purpose: iOS draws the skip button itself,
 * from the interval we hand it, and it only has a numbered glyph for these
 * values. Measured, not assumed - `NSImage(systemSymbolName: "goforward.N")`
 * resolves for 5, 10, 15, 30, 45, 60, 75 and 90, and for nothing else.
 * An unsupported value would still skip correctly, but the button would come
 * up without its number.
 */
export const WIDGET_SKIP_INTERVALS = [5, 10, 15, 30, 45, 60, 75, 90]

/**
 * The row's height, in points.
 *
 * Given to the host rather than measured from its content: a `Host` reports the
 * size of its SwiftUI content an image or more late, and the row would jump
 * once on the way in. `lineLimit(1)` keeps the label inside it.
 */
const ROW_HEIGHT = 34

/** Matches the `text-lg` the surrounding settings rows are written in. */
const LABEL_SIZE = 18

export function formatSkipInterval(seconds: number) {
  if (seconds < 60) return `${seconds} secs`

  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60

  if (remainder === 0) return `${minutes} min`

  return `${minutes} min, ${remainder} secs`
}

type Props = {
  label: string
  value: number
  onValueChange: (value: number) => void
  /** Defaults to the reader's list; the Lock Screen passes its own. */
  intervals?: number[]
}

/**
 * A settings row backed by a native SwiftUI menu picker, so the list of
 * intervals appears as the standard iOS popup with a checkmark on the
 * current value.
 *
 * The label lives inside SwiftUI too, and that is the point. With the label on
 * the React Native side and only the picker hosted, the value came out a dozen
 * points above its label - in one section of the settings and not in another,
 * from byte-for-byte identical JSX. Instrumented rather than guessed:
 * `onLayout` reported the four rows identical to the tenth of a point
 * (`row h=34.3`, `wrap y=0 h=34.3`), so the offset lived inside the hosted view,
 * where no React Native layout can reach it. Aligning the two against each
 * other inside one `HStack` removes the seam they were misaligned across.
 */
export function SkipIntervalPicker({
  label,
  value,
  onValueChange,
  intervals = SKIP_INTERVALS,
}: Props) {
  const { dark, foreground } = useColorTheme()

  // The stored value may not be one of the offered intervals (an older
  // preference, or one changed by hand), so fall back to the nearest one
  // rather than leaving the picker with nothing selected.
  const selection = intervals.includes(value)
    ? value
    : intervals.reduce((closest, interval) =>
        Math.abs(interval - value) < Math.abs(closest - value)
          ? interval
          : closest,
      )

  return (
    <Host
      style={{ width: "100%", height: ROW_HEIGHT }}
      colorScheme={dark ? "dark" : "light"}
    >
      <HStack spacing={16}>
        <NativeText
          modifiers={[
            font({ size: LABEL_SIZE }),
            foregroundStyle(foreground),
            lineLimit(1),
          ]}
        >
          {label}
        </NativeText>
        <Spacer />
        <Picker
          modifiers={[pickerStyle("menu")]}
          selection={selection}
          onSelectionChange={onValueChange}
        >
          {intervals.map((interval) => (
            <NativeText key={interval} modifiers={[tag(interval)]}>
              {formatSkipInterval(interval)}
            </NativeText>
          ))}
        </Picker>
      </HStack>
    </Host>
  )
}
