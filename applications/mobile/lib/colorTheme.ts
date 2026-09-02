import { type ColorTheme } from "@/database/preferencesTypes"

/**
 * The Light and Dark modes are fixed palettes, not entries picked out of
 * `colorThemes` - that list holds nothing but the reader's own themes now.
 */
export const builtInLightTheme: ColorTheme = {
  name: "Light",
  // Black on white: what Kindle's "White" and Apple Books both settle on.
  foreground: "#000000",
  background: "#FFFFFF",
  isDark: false,
}

export const builtInDarkTheme: ColorTheme = {
  name: "Dark",
  // Not pure white on pure black. That combination is the harsher of the two
  // conventions - fine on an OLED battery, but thin letterforms bloom against
  // it over a long read. These are the Material / Kobo values instead.
  foreground: "#E6E6E6",
  background: "#121212",
  isDark: true,
}

/**
 * Whether a background colour reads as a dark surface. A custom theme no
 * longer asks the reader to declare this - it is a property of the colour they
 * picked, and asking was one more thing to get wrong.
 *
 * sRGB relative luminance, which weights green far above blue because that is
 * how the eye works: #0000FF is a dark surface, #FFFF00 is not, and a naive
 * average of the channels gets both backwards.
 */
export function isDarkColor(hex: string): boolean {
  const value = hex.replace("#", "")
  if (value.length < 6) return false

  const red = parseInt(value.slice(0, 2), 16)
  const green = parseInt(value.slice(2, 4), 16)
  const blue = parseInt(value.slice(4, 6), 16)

  if (Number.isNaN(red) || Number.isNaN(green) || Number.isNaN(blue)) {
    return false
  }

  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255 < 0.5
}

/**
 * The palette to paint, and which of Uniwind's two themes to hang it on. Every
 * other token (borders, muted text, the active button) is derived from these
 * two colours, but the app still has to know whether it is broadly light or
 * dark for the things it does not own: the status bar and the system chrome.
 */
export function resolveColorTheme(
  darkMode: boolean | "auto" | "custom",
  colorThemes: ColorTheme[],
  customTheme: string,
  systemPrefersDark: boolean,
): { theme: ColorTheme; uniwindTheme: "light" | "dark" } {
  if (darkMode === "custom") {
    const theme = colorThemes.find((candidate) => candidate.name === customTheme)
    // No themes yet, or the chosen one was deleted: Light is the fallback, so
    // the mode is never a dead end.
    if (!theme) return { theme: builtInLightTheme, uniwindTheme: "light" }

    return {
      theme,
      uniwindTheme: isDarkColor(theme.background) ? "dark" : "light",
    }
  }

  const dark = darkMode === "auto" ? systemPrefersDark : darkMode

  return dark
    ? { theme: builtInDarkTheme, uniwindTheme: "dark" }
    : { theme: builtInLightTheme, uniwindTheme: "light" }
}
