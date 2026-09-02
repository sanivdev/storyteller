import { Appearance } from "react-native"
import { Uniwind } from "uniwind"

import { getPreferences } from "@/database/preferences"
import {
  type ColorTheme,
  type Preferences,
} from "@/database/preferencesTypes"
import {
  builtInDarkTheme,
  builtInLightTheme,
  resolveColorTheme,
} from "@/lib/colorTheme"
import { localApi } from "@/store/localApi"

import { startAppListening } from "./listenerMiddleware"

/**
 * Paint the whole app from one palette. Every token below is derived from the
 * theme's two colours, so a theme only ever has to name a foreground and a
 * background.
 */
function themeVariables({ foreground, background }: ColorTheme) {
  return {
    "--color-background": background,
    "--color-foreground": foreground,
    "--color-card": background,
    "--color-card-foreground": foreground,
    "--color-secondary-foreground": foreground,
    "--color-secondary": `${foreground}19`,
    "--color-border": `${foreground}38`,
    "--color-input": `${foreground}38`,
  }
}

function applyColorTheme(preferences: Preferences) {
  const { theme, uniwindTheme } = resolveColorTheme(
    preferences.darkMode,
    preferences.colorThemes,
    preferences.customTheme,
    Appearance.getColorScheme() === "dark",
  )

  // Both of Uniwind's themes get the built-in palette first, and only then is
  // the active one overwritten. Uniwind keeps whatever was last written into a
  // theme, so without this a custom palette would stay behind in the theme it
  // was painted into and come back on the next system flip - or when the
  // reader leaves Custom mode.
  Uniwind.updateCSSVariables("light", themeVariables(builtInLightTheme))
  Uniwind.updateCSSVariables("dark", themeVariables(builtInDarkTheme))
  Uniwind.updateCSSVariables(uniwindTheme, themeVariables(theme))

  // "custom" is ours, not Uniwind's: it follows the chosen theme's own
  // lightness, so the status bar and system chrome agree with the page.
  Uniwind.setTheme(preferences.darkMode === "auto" ? "system" : uniwindTheme)
}


startAppListening({
  matcher: localApi.endpoints.updateGlobalPreference.matchPending,
  effect: async (_, listenerApi) => {
    const { data: preferences } =
      localApi.endpoints.getGlobalPreferences.select()(listenerApi.getState())

    if (!preferences) return

    // Re-applied on every preference change rather than only when the palette
    // itself moved: leaving a custom theme has to put the built-in colours
    // back, and Uniwind holds onto whatever was written into a theme last.
    applyColorTheme(preferences)
  },
})

startAppListening({
  predicate: () => true,
  effect: async (_, listenerApi) => {
    listenerApi.unsubscribe()
    const preferences = await getPreferences()

    if (!preferences) return

    applyColorTheme(preferences)
  },
})
