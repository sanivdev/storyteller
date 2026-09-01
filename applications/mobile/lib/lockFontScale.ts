import { NativeModules, Platform } from "react-native"

type ContentSizeMultipliers = Record<string, number>

type AccessibilityManagerModule = {
  setAccessibilityContentSizeMultipliers: (
    multipliers: ContentSizeMultipliers,
  ) => void
}

/**
 * Refuse iOS Dynamic Type ("Settings > Accessibility > Display & Text Size >
 * Larger Text") app-wide.
 *
 * React Native scales every `<Text allowFontScaling>` by a single multiplier
 * held natively by RCTAccessibilityManager, looked up from the device's current
 * content size category. Overwriting that table with 1.0 for *every* category
 * neutralises the scaling at the source: it covers third-party components and
 * navigation headers too, which per-component `allowFontScaling={false}` props
 * never could.
 *
 * The table is consulted again on every content size category change, so this
 * holds even if the setting is changed while the app runs.
 *
 * Every category must be listed: a missing one makes the native lookup log an
 * error (`Can't determine multiplier for category`) before falling back to 1.0.
 */
export function lockFontScale() {
  if (Platform.OS !== "ios") return

  const accessibilityManager = (
    NativeModules as Record<string, AccessibilityManagerModule | undefined>
  )["AccessibilityManager"]

  if (!accessibilityManager) return

  accessibilityManager.setAccessibilityContentSizeMultipliers({
    extraSmall: 1.0,
    small: 1.0,
    medium: 1.0,
    large: 1.0,
    extraLarge: 1.0,
    extraExtraLarge: 1.0,
    extraExtraExtraLarge: 1.0,
    accessibilityMedium: 1.0,
    accessibilityLarge: 1.0,
    accessibilityExtraLarge: 1.0,
    accessibilityExtraExtraLarge: 1.0,
    accessibilityExtraExtraExtraLarge: 1.0,
  })
}
