import { ChevronsUpDown } from "lucide-react-native"
import { ActionSheetIOS, Pressable, View } from "react-native"

import { useColorTheme } from "@/hooks/useColorTheme"

import { Icon } from "./ui/icon"
import { Text } from "./ui/text"

/**
 * The tint the SwiftUI picker drew its value in, kept so this row looks exactly
 * like the one it replaces. It is the iOS system blue, not the app's accent.
 */
const VALUE_COLOR = { light: "#007AFF", dark: "#0A84FF" }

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
 * A settings row that opens the standard iOS action sheet to pick an interval.
 *
 * It used to be a SwiftUI menu picker in an `@expo/ui` `<Host>`, and that is
 * what the Lock Screen rows came out misaligned from: the value sat a dozen
 * points above its label, in one section and not in the other, with the two
 * built from byte-for-byte identical JSX. Instrumented rather than guessed -
 * `onLayout` reported the four rows identical to the tenth of a point
 * (`row h=34.3`, `wrap y=0 h=34.3`), so the offset was inside the hosted
 * SwiftUI view, where no React Native layout can reach it. Same conclusion as
 * the `Switch` before it: on iOS, take the React Native equivalent.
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
  // rather than showing something the sheet cannot select.
  const selection = intervals.includes(value)
    ? value
    : intervals.reduce((closest, interval) =>
        Math.abs(interval - value) < Math.abs(closest - value)
          ? interval
          : closest,
      )

  function openSheet() {
    // An action sheet has no checkmark of its own, so the current value carries
    // one - the menu it replaces showed one, and without it there is nothing in
    // the sheet saying where you are.
    const options = [
      ...intervals.map((interval) =>
        interval === selection
          ? `${formatSkipInterval(interval)}  \u2713`
          : formatSkipInterval(interval),
      ),
      "Cancel",
    ]

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: label,
        options,
        cancelButtonIndex: intervals.length,
      },
      (index) => {
        const interval = intervals[index]
        if (interval === undefined) return
        onValueChange(interval)
      },
    )
  }

  return (
    <Pressable
      accessibilityLabel={`${label}: ${formatSkipInterval(selection)}`}
      accessibilityRole="button"
      className="w-full flex-row items-center justify-between gap-4"
      onPress={openSheet}
    >
      <Text
        maxFontSizeMultiplier={1}
        numberOfLines={1}
        className="shrink pr-3 text-lg"
      >
        {label}
      </Text>
      <View className="flex-row items-center gap-1">
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          className="text-lg"
          style={{ color: dark ? VALUE_COLOR.dark : VALUE_COLOR.light }}
        >
          {formatSkipInterval(selection)}
        </Text>
        <Icon
          as={ChevronsUpDown}
          size={18}
          color={dark ? VALUE_COLOR.dark : VALUE_COLOR.light}
        />
      </View>
    </Pressable>
  )
}
