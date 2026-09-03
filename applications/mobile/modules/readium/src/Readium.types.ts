import { type UUID } from "crypto"

import {
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native"

import { type Highlight } from "@/database/highlights"
import {
  type CustomFont,
  type ReadaloudDecoratorStyle,
} from "@/database/preferencesTypes"

export type ReadiumLocation = {
  fragments?: string[]
  progression?: number
  position?: number
  totalProgression?: number
  cssSelector?: string
  partialCfi?: string
  domRange?: {
    start: {
      cssSelector: string
      textNodeIndex: number
      charOffset?: number
    }
    end?: {
      cssSelector: string
      textNodeIndex: number
      charOffset?: number
    }
  }
}

export type ReadiumLocator = {
  href: string
  type: string
  title?: string
  locations?: ReadiumLocation
  target?: number // I don't know what this is but it shows up sometimes
  text?: {
    after?: string
    before?: string
    highlight?: string
  }
}

export type TimestampedLocator = {
  timestamp: number
  locator: ReadiumLocator
}

export type ReadiumLocalizedString = string | Record<string, string>

export type ReadiumLink = {
  href: string
  type?: string
  templated?: string
  title?: string
  rel?: string | string[]
  height?: number
  width?: number
  bitrate?: number
  duration?: number
  language?: string | string[]
  alternate?: ReadiumLink[]
  children?: ReadiumLink[]
  properties?: {
    mediaOverlay?: string
    contains?: Array<
      "mathml" | "onix" | "remote-resources" | "js" | "svg" | "xmp"
    >
    layout?: "fixed" | "reflowable"
    encrypted?: {
      algorithm: string
      compression: string
      originalLength: number
      profile: string
      scheme: string
    }
    clipped?: boolean
    fit?: "contain" | "cover" | "width" | "height"
    orientation?: "auto" | "landscape" | "portrait"
    page?: "left" | "right" | "center"
    spread?: "auto" | "both" | "none" | "landscape"
  }
}

export type ReadiumClip = {
  relativeUrl: string
  fragmentId: string
  start: number
  end: number
  duration: number
  locator: ReadiumLocator
}

export type ReadiumTextFragment = {
  href: string
  fragment: string
  locator: ReadiumLocator
}

export type ReadiumContributor =
  | string
  | {
      name: ReadiumLocalizedString
      identifier?: string
      sortAs?: string
      role?: string | string[]
      position?: number
      links?: ReadiumLink[]
    }

export type ReadiumSubject =
  | string
  | {
      name: ReadiumLocalizedString
      sortAs?: string
      code?: string
      scheme?: string
      links?: ReadiumLink[]
    }

export type ReadiumManifest = {
  "@context": string | string[]
  metadata: {
    identifier?: string
    "@type"?: string
    conformsTo?: string | string[]
    title: ReadiumLocalizedString
    sortAs?: ReadiumLocalizedString
    subtitle?: ReadiumLocalizedString
    accessibility?: {
      conformsTo?: string | string[]
      certification?: {
        certifiedBy?: string
        credential?: string
        report?: string
      }
      summary?: string
      accessMode?: Array<
        | "auditory"
        | "chartOnVisual"
        | "chemOnVisual"
        | "colorDependent"
        | "diagromOnVisual"
        | "mathOnVisual"
        | "musicOnVisual"
        | "tactile"
        | "textOnVisual"
        | "textual"
        | "visual"
      >
      acessModeSufficient?: Array<"auditory" | "tactile" | "textual" | "visual">
      feature?: Array<
        | "annotations"
        | "ARIA"
        | "bookmarks"
        | "index"
        | "printPageNumbers"
        | "readingOrder"
        | "structuralNavigation"
        | "tableOfContents"
        | "taggedPDF"
        | "alternativeText"
        | "audioDescription"
        | "captions"
        | "describedMath"
        | "longDescription"
        | "rubyAnnotations"
        | "signLanguage"
        | "transcript"
        | "displayTransformability"
        | "synchronizedAudioText"
        | "timingControl"
        | "unlocked"
        | "ChemML"
        | "latex"
        | "MathML"
        | "ttsMarkup"
        | "highContrastAudio"
        | "highContrastDisplay"
        | "largePrint"
        | "braille"
        | "tactileGraphic"
        | "tactileObject"
        | "none"
      >
      hazard?: Array<
        | "flashing"
        | "noFlashingHazard"
        | "motionSimulation"
        | "noMotionSimulationHazard"
        | "sound"
        | "noSoundHazard"
        | "unknown"
        | "none"
      >
    }
    modified?: string
    published?: string
    language?: string | string[]
    author?: ReadiumContributor | ReadiumContributor[]
    translator?: ReadiumContributor | ReadiumContributor[]
    editor?: ReadiumContributor | ReadiumContributor[]
    artist?: ReadiumContributor | ReadiumContributor[]
    illustrator?: ReadiumContributor | ReadiumContributor[]
    letterer?: ReadiumContributor | ReadiumContributor[]
    penciler?: ReadiumContributor | ReadiumContributor[]
    colorist?: ReadiumContributor | ReadiumContributor[]
    inker?: ReadiumContributor | ReadiumContributor[]
    narrator?: ReadiumContributor | ReadiumContributor[]
    contributor?: ReadiumContributor | ReadiumContributor[]
    publisher?: ReadiumContributor | ReadiumContributor[]
    imprint?: ReadiumContributor | ReadiumContributor[]
    subject?: ReadiumSubject[]
    readingProgression?: "rtl" | "ltr" | "ttb" | "btt" | "auto"
    description?: string
    duration: number
    numberOfPages?: number
    belongsTo?: {
      collection?: ReadiumContributor | ReadiumContributor[]
      series?: ReadiumContributor | ReadiumContributor[]
    }
    presentation?: {
      layout?: "fixed" | "reflowable"
    }
  }
  links: ReadiumLink[]
  readingOrder: Array<ReadiumLink & { type: string }>
  resources?: Array<ReadiumLink & { type: string }>
  toc?: ReadiumLink[]
  pageList?: ReadiumLink[]
  landmarks?: ReadiumLink[]
  loa?: ReadiumLink[]
  loi?: ReadiumLink[]
  lot?: ReadiumLink[]
  lov?: ReadiumLink[]
}

export type EPUBViewProps = {
  style: StyleProp<ViewStyle>
  bookUuid: UUID
  locator: ReadiumLocator | null
  highlights: Highlight[]
  colorTheme: { foreground: string; background: string }
  fontScale?: number | undefined
  lineHeight?: number | undefined
  paragraphSpacing?: number | undefined
  textAlign?: "justify" | "left" | undefined
  hyphenation?: boolean | undefined
  paragraphIndent?: number | undefined
  fontFamily?: string | undefined
  readaloudColor?: string | undefined
  readaloudDecoratorStyle?: ReadaloudDecoratorStyle | undefined
  scrollMode?: boolean | undefined
  /**
   * How long the narration waits, in seconds, before recentring the text on the
   * sentence being read - counted from the reader's last gesture.
   */
  narrationRecenterDelay?: number | undefined
  customFonts?: CustomFont[] | undefined
  /**
   * The reader's side margins, in points, applied as CSS inside the page.
   *
   * Named away from `marginLeft` / `marginRight` for the reason spelled out on
   * `toolbarInset` below: React Native reads those names as Yoga layout props
   * on a host component, so each value was also applied as a real margin on the
   * native view. The margin was charged twice - once by shrinking the web view,
   * once by the CSS - which is why a 24pt setting produced equal insets of 20
   * on both sides in an old measurement instead of 24 and 0.
   */
  pageInsetLeft?: number | undefined
  pageInsetRight?: number | undefined
  /**
   * Height the floating toolbar covers, reserved through Readium's content
   * inset so nothing scrolls above the start of a chapter. Not a reading
   * margin: it is the measured height of the bar, and there is no preference
   * behind it.
   *
   * Not named `marginTop`, which it used to be: React Native reads that name as
   * a Yoga layout prop on a host component, so the value was *also* applied as
   * a real margin. Measured - the native view sat at 91 inside a parent at 0 -
   * so the bar's height was reserved twice, once by the phantom margin and once
   * by the inset. Keep any new prop here clear of layout prop names.
   */
  toolbarInset?: number | undefined
  pageInsetBottom?: number | undefined
  onHighlightTap?: (
    event: NativeSyntheticEvent<{
      decoration: UUID
      x: number
      y: number
      start?: number
      end?: number
      text?: string
    }>,
  ) => void
  onLocatorChange?: (event: NativeSyntheticEvent<ReadiumLocator>) => void
  onMiddleTouch?: (event: NativeSyntheticEvent<void>) => void
  onScroll?: (event: NativeSyntheticEvent<{ direction: "up" | "down" }>) => void
  /**
   * Where the chapter has got to, for the scroll bar on the right edge.
   *
   * Fires for every scroll, the narration's own following included: the thumb
   * has to be in the right place the next time the bar shows itself. `user`
   * says whose scroll it was, and it is the only thing that may reveal the bar.
   *
   * `readableHeight` is the height the reader can actually see - the viewport
   * less the top bar it passes behind - never `innerHeight`.
   */
  onScrollProgress?: (
    event: NativeSyntheticEvent<{
      scrollTop: number
      maxScrollTop: number
      readableHeight: number
      user: boolean
      /** A new chapter: what the bar knows of the old one no longer holds. */
      reset?: boolean
    }>,
  ) => void
  // Fires only when a loaded chapter's injected script died partway.
  onDebug?: (
    event: NativeSyntheticEvent<{ tag: string; report: string }>,
  ) => void
  onSelection?: (
    event: NativeSyntheticEvent<TextSelection | { cleared: true }>,
  ) => void
  onDoubleTouch?: (event: NativeSyntheticEvent<ReadiumLocator>) => void
  /**
   * A single tap on a narrated sentence, which offers to start the audio there
   * rather than starting it. `cleared` says the offer is off - the reader
   * scrolled, turned a chapter, or the narration reached the sentence on its
   * own.
   *
   * Never fires for a tap on a highlight, nor for a side tap at the end of a
   * chapter: both of those mean something else and are handled first.
   */
  onSentenceTap?: (
    event: NativeSyntheticEvent<
      { locator: ReadiumLocator; fragment: string } | { cleared: true }
    >,
  ) => void
  onError?: (
    event: NativeSyntheticEvent<{
      errorDescription: string
      failureReason: string
      recoverySuggestion: string
    }>,
  ) => void
  onShowFootnote?: (event: NativeSyntheticEvent<{ content: string }>) => void
  isPlaying?: boolean
}

export type FragmentPageProportion = {
  crossesPage: boolean
  proportionOnCurrentPage: number
}

/**
 * A span of text, counted in characters of the chapter's text content. Two
 * text-quote locators can't be compared, so highlights are merged, resized and
 * split in this space instead.
 */
export type TextSpan = {
  start: number
  end: number
}

export type HighlightSpan = TextSpan & { id: UUID }

export type TextSelection = TextSpan & {
  text: string
  x: number
  y: number
  /** The highlight the selection sits inside, if it sits inside one. */
  enclosingHighlight?: HighlightSpan | null
}

export type HighlightGeometry = {
  selection: TextSelection | null
  highlights: HighlightSpan[]
}

export type EPUBViewRef = {
  goForward: () => Promise<void>
  goBackward: () => Promise<void>
  /**
   * Scrolls the current chapter to a proportion of its length - the reader
   * dragging the scroll bar's thumb. Counts as their own gesture, so it arms
   * the narration recentering cooldown just as a swipe does.
   */
  setChapterProgression: (progression: number) => Promise<void>
  getFragmentPageProportion: (
    fragmentId: string,
  ) => Promise<FragmentPageProportion | null>
  /**
   * Announces a chapter the reader asked for - from the table of contents, or
   * a search result. It goes through even while the narration recentering is
   * paused, and nothing else moves the page until it has.
   */
  noteReaderNavigationRequest: (href: string) => Promise<void>
  getPreviewPassage: () => Promise<string | null>
  /**
   * The current selection and every highlight drawn on the current chapter,
   * as a JSON `HighlightGeometry`.
   */
  getHighlightGeometry: () => Promise<string | null>
  /**
   * Turns a span back into a locator that can be stored, along with the
   * paragraph it sits in - the context the highlights list shows. The
   * locator's own before/after are Readium's anchor and stop at 200
   * characters, so they cannot stand in for it.
   */
  buildHighlightLocator: (
    start: number,
    end: number,
  ) => Promise<{
    locator: ReadiumLocator
    contextBefore?: string
    contextAfter?: string
  } | null>
  clearTextSelection: () => Promise<void>
  /**
   * Withdraws a standing "play from here" offer: the pale mark goes, and the
   * narration is free to move the page again.
   */
  clearPendingPlay: () => Promise<void>
  /**
   * Scrolls a highlight into view. False while the chapter holding it is not
   * drawn yet.
   */
  scrollHighlightIntoView: (id: UUID) => Promise<boolean>
  /**
   * Marks the words a search result matched, in blue and behind the text. It is
   * a pointer, not a selection: no handles, no menu, and the reader's next move
   * takes it away.
   */
  showSearchResult: (locator: ReadiumLocator) => Promise<void>
  /**
   * Brings the marked words to the height a narrated sentence lands at. False
   * while the chapter holding them is not drawn yet.
   */
  scrollSearchResultIntoView: () => Promise<boolean>
  /**
   * Where the page actually sits right now, as a JSON `ExactReadingPosition`:
   * the first visible element and how far its top is from the top of the
   * window. The saved locator only names an element; this says where on the
   * screen it was.
   */
  getExactPosition: () => Promise<string | null>
  /**
   * Puts a saved exact position back. False while the chapter holding it isn't
   * drawn yet, so the caller can wait and try again.
   */
  restoreExactPosition: (positionJson: string) => Promise<boolean>
}

export type ExactReadingPosition = {
  href: string
  /** Null in a plain ebook, which has no read-aloud fragments. */
  fragmentId: string | null
  /** -1 when a fragment identifies the element instead. */
  blockIndex: number
  offsetTop: number
}

export interface StorytellerTrack {
  uri: string
  bookUuid: string
  duration: number
  bookTitle: string
  title: string
  author: string | null
  coverUri: string | null
  relativeUri: string
  narrator: string | null
  mimeType: string
}
