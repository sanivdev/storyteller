export const defaultPreferences: Preferences = {
  darkMode: "auto",
  showReaderUi: false,
  // Empty by design: Light and Dark are fixed palettes (see lib/colorTheme),
  // and this list holds only the themes the reader creates.
  colorThemes: [],
  customTheme: "",
  typography: {
    scale: 1.0,
    lineHeight: 1.4,
    paragraphSpacing: 0.5,
    alignment: "justify",
    hyphenation: true,
    paragraphIndent: true,
    fontFamily: "Literata",
  },
  layout: {
    margins: {
      vertical: 1.0,
      horizontal: 1.0,
    },
    marginLeft: 0,
    marginRight: 0,
    columns: "auto",
    animation: true,
    scroll: false,
  },
  floatingToolbar: false,
  readaloudColor: "yellow",
  readaloudDecoratorStyle: "highlight",
  customFonts: [],
  automaticRewind: {
    enabled: true,
    afterInterruption: 3,
    afterBreak: 10,
  },
  hideStatusbar: {
    enabled: true,
  },
  skipIntervals: {
    rewind: 15,
    forward: 30,
  },
  // The same values the remote commands used to carry hard-coded, so nothing
  // changes for anyone who never opens the setting.
  widgetSkipIntervals: {
    rewind: 15,
    forward: 30,
  },
  narrationRecenterDelay: 8,
  logLevel: "info",
}

export type ColorTheme = {
  name: string
  foreground: string
  background: string
  isDark: boolean
}

type TypographyPreferences = {
  scale: number
  lineHeight: number
  paragraphSpacing: number
  alignment: "left" | "justify"
  hyphenation: boolean
  paragraphIndent: boolean
  fontFamily: string
}

type LayoutPreferences = {
  margins: {
    vertical: number
    horizontal: number
  }
  marginLeft?: number
  marginRight?: number
  columns: 1 | 2 | "auto"
  animation: boolean
  scroll?: boolean
}

type AudioPreferences = {
  speed: number
  readaloudSpeed: number
}

// How far the rewind / forward buttons jump, in seconds. Shared by the reader's
// mini player and the audio-only player so both buttons behave the same way.
export type SkipIntervalPreferences = {
  rewind: number
  forward: number
}

/**
 * How far the Lock Screen and Control Center buttons jump, in seconds.
 *
 * Deliberately separate from `skipIntervals`: in the reader you are looking at
 * the text and nudge it, on the Lock Screen you are walking or driving and
 * usually want a bigger jump.
 *
 * Only the values iOS can draw a numbered glyph for are offered - see
 * `WIDGET_SKIP_INTERVALS` in `components/SkipIntervalPicker.tsx`.
 */
export type WidgetSkipIntervalPreferences = SkipIntervalPreferences

type AutomaticRewindPreferences = {
  enabled: boolean
  afterInterruption: number
  afterBreak: number
}

export type ReadaloudDecoratorStyle = "highlight" | "underline"

export interface BookPreferences {
  typography?: Partial<TypographyPreferences>
  layout?: Partial<LayoutPreferences>
  audio?: Partial<AudioPreferences>
  readaloudColor?: string
  readaloudDecoratorStyle?: ReadaloudDecoratorStyle
  detailView?: {
    mode: "audio" | "text"
    scope: "chapter" | "book"
  }
}

export type CustomFont = {
  filename: string
  name: string
  type: "ttf" | "otf"
}

export type HideStatusbarPreferences = {
  enabled: boolean
}

export interface Preferences {
  darkMode: boolean | "auto" | "custom"
  colorThemes: ColorTheme[]
  showReaderUi: boolean
  /**
   * Name of the theme in `colorThemes` to paint while `darkMode` is "custom".
   * Empty, or naming a theme that has since been deleted, falls back to Light.
   */
  customTheme: string
  typography: TypographyPreferences
  layout: LayoutPreferences
  readaloudColor: string
  readaloudDecoratorStyle: ReadaloudDecoratorStyle
  customFonts: CustomFont[]
  hideStatusbar: HideStatusbarPreferences
  automaticRewind: AutomaticRewindPreferences
  skipIntervals: SkipIntervalPreferences
  widgetSkipIntervals: WidgetSkipIntervalPreferences
  /**
   * How long the narration waits, in seconds, before recentring the text on the
   * sentence being read - counted from the reader's last gesture. It keeps the
   * page from being pulled away from a reader who is reading on their own, and
   * it covers chapter changes too.
   */
  narrationRecenterDelay: number
  logLevel: "debug" | "info" | "error"
  floatingToolbar: boolean
}
