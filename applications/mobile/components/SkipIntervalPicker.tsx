import { Host, Picker, Text as NativeText } from "@expo/ui/swift-ui"
import { pickerStyle, tag } from "@expo/ui/swift-ui/modifiers"
import { View } from "react-native"

import { useColorTheme } from "@/hooks/useColorTheme"

import { Text } from "./ui/text"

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
 */
export function SkipIntervalPicker({
  label,
  value,
  onValueChange,
  intervals = SKIP_INTERVALS,
}: Props) {
  const { dark } = useColorTheme()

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
    <View className="w-full flex-row items-center justify-between gap-4">
      <Text
        maxFontSizeMultiplier={1}
        numberOfLines={1}
        className="shrink pr-3 text-lg"
      >
        {label}
      </Text>
      <Host matchContents colorScheme={dark ? "dark" : "light"}>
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
      </Host>
    </View>
  )
}
