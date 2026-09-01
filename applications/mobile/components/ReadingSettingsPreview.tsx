import * as FileSystem from "expo-file-system/legacy"
import { useEffect, useMemo, useRef, useState } from "react"
import { View } from "react-native"
import { WebView } from "react-native-webview"

import {
  type Preferences,
  defaultPreferences,
} from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { getCustomFontUrl } from "@/store/persistence/fonts"

// Shown when there is nothing to extract - a chapter made of images, a title
// page, or the settings reached from somewhere other than an open book. Public
// domain (Melville, 1851), so it ships with the app without a licence.
const FALLBACK_PASSAGE = `
<p class="st-p">Call me Ishmael. Some years ago—never mind how long precisely—having
little or no money in my purse, and nothing particular to interest me on
shore, I thought I would sail about a little and see the watery part of the
world.</p>
<p class="st-p">It is a way I have of driving off the spleen and regulating the
circulation. Whenever I find myself growing grim about the mouth; whenever it
is a damp, drizzly November in my soul; whenever I find myself involuntarily
pausing before coffin warehouses, and bringing up the rear of every funeral I
meet; then, I account it high time to get to sea as soon as I can.</p>
<p class="st-p">This is my substitute for pistol and ball. With a philosophical flourish
Cato throws himself upon his sword; I quietly take to the ship.</p>
`

// CSS matches on the family name a font registers with the system, which is not
// always the name the app knows it by: Literata ships as a Medium-only face and
// registers as "Literata Medium", so `font-family: Literata` finds nothing and
// the preview silently falls back to a system serif. Imported fonts arrive
// through @font-face under their own name and need no mapping.
function webFontStack(fontFamily: string) {
  switch (fontFamily) {
    case "Literata":
      return `"Literata Medium", "Literata"`
    default:
      return `"${fontFamily}"`
  }
}

/** What the reader's own text measured, in pixels, when the settings opened. */
type PassageMetrics = {
  /** Share of the reader's width, not pixels - the panel may be a different size. */
  paddingLeftRatio: number
  paddingRightRatio: number
  rootFontSize: number
  fontSize: number
  lineHeight: number
  /** How a chapter heading is set in this book, when the chapter has one. */
  headingSize: number | null
  headingWeight: string | null
  headingLetterSpacing: string | null
}

// Sensible-looking numbers for the fallback passage, which has no reader to be
// measured against.
const FALLBACK_METRICS: PassageMetrics = {
  paddingLeftRatio: 0.06,
  paddingRightRatio: 0.06,
  rootFontSize: 16,
  fontSize: 16,
  lineHeight: 16 * 1.4,
  headingSize: null,
  headingWeight: null,
  headingLetterSpacing: null,
}

function parsePassage(passage: string | null) {
  if (!passage) return null
  try {
    return JSON.parse(passage) as { html: string; metrics: PassageMetrics }
  } catch {
    return null
  }
}

// The two bundled families are registered in Info.plist under UIAppFonts, so the
// web view - same process - can name them directly. A font the reader imported
// is only a file in our documents directory, and WKWebView will not read it out
// of an HTML string, so it has to travel inside the page.
function useCustomFontFace(
  fontFamily: string,
  customFonts: Preferences["customFonts"],
) {
  const custom = customFonts.find(({ name }) => name === fontFamily)
  const [fontFace, setFontFace] = useState<string | null>(null)

  useEffect(() => {
    if (!custom) {
      setFontFace(null)
      return
    }

    let cancelled = false
    void FileSystem.readAsStringAsync(getCustomFontUrl(custom.filename), {
      encoding: FileSystem.EncodingType.Base64,
    })
      .then((base64) => {
        if (cancelled) return
        setFontFace(
          `@font-face { font-family: "${custom.name}";` +
            ` src: url("data:font/ttf;base64,${base64}"); }`,
        )
      })
      .catch(() => {
        // Preview falls back to the system serif; the reader itself is
        // unaffected, so this is not worth surfacing.
        if (!cancelled) setFontFace(null)
      })

    return () => {
      cancelled = true
    }
  }, [custom])

  return fontFace
}

type Props = {
  passage: string | null
  preferences: Preferences
}

/**
 * The live sample at the top of the reading settings. It renders the passage the
 * reader just left, pinned by its first line to the top of the panel, so a
 * setting visibly acts on the text instead of moving it: everything grows
 * downwards, into a fade that shows the passage carries on past the panel.
 *
 * It has to be a web view rather than React Native text. Hyphenation, real
 * justification and first-line indent are the settings most worth previewing,
 * and none of them exist in React Native's text engine - the preview would
 * quietly disagree with the reader.
 */
export function ReadingSettingsPreview({ passage, preferences }: Props) {
  const { foreground, background } = useColorTheme()
  // An undefined here would not show up as a missing setting but as a broken
  // one: `font-size: NaNpx` and `text-align: undefined` are dropped by the
  // parser, and the preview quietly stops matching the reader.
  const typography = {
    ...defaultPreferences.typography,
    ...preferences.typography,
  }
  const layout = { ...defaultPreferences.layout, ...preferences.layout }
  const fontFace = useCustomFontFace(
    typography.fontFamily,
    preferences.customFonts,
  )

  // The passage can blink back to null while the modal settles - a re-render of
  // the reader behind us re-runs the extraction. Dropping to the canned excerpt
  // and its invented measurements for those few frames is what makes the
  // preview look right and then wrong, so the last good one is kept.
  const lastParsed = useRef<{ html: string; metrics: PassageMetrics } | null>(
    null,
  )
  const parsed = parsePassage(passage) ?? lastParsed.current
  if (parsed) lastParsed.current = parsed

  // The measurements only describe the settings that were in effect when they
  // were taken, so the settings of that moment have to be kept alongside them:
  // together they give the scale factor for everything the reader changes from
  // here on.
  const captured = useRef<{
    metrics: PassageMetrics
    scale: number
    lineHeight: number
    marginLeft: number
    marginRight: number
  } | null>(null)

  if (parsed && !captured.current) {
    captured.current = {
      metrics: parsed.metrics,
      scale: typography.scale,
      lineHeight: typography.lineHeight,
      marginLeft: layout.marginLeft ?? 0,
      marginRight: layout.marginRight ?? 0,
    }
  }

  const html = useMemo(() => {
    const body = parsed?.html ?? FALLBACK_PASSAGE
    // Without a measurement to scale from, the reference has to be a constant.
    // Reading the current settings here instead made every ratio come out as 1,
    // which looks exactly like a preview that ignores the sliders.
    const base = captured.current ?? {
      metrics: FALLBACK_METRICS,
      scale: defaultPreferences.typography.scale,
      lineHeight: defaultPreferences.typography.lineHeight,
      marginLeft: defaultPreferences.layout.marginLeft ?? 0,
      marginRight: defaultPreferences.layout.marginRight ?? 0,
    }
    const m = base.metrics

    // Everything scales from what was measured rather than being rebuilt from
    // the settings, so the preview cannot drift away from the reader.
    const growth = typography.scale / base.scale
    const rootSize = m.rootFontSize * growth
    const fontSize = m.fontSize * growth
    // The ratio the reader's own text ended up with, not the raw setting:
    // ReadiumCSS applies a compensation of its own on top of it.
    const lineRatio = m.lineHeight / m.fontSize / base.lineHeight
    const lineHeight = typography.lineHeight * lineRatio

    const paddingLeft = `calc(${m.paddingLeftRatio * 100}% + ${
      (layout.marginLeft ?? 0) - base.marginLeft
    }px)`
    const paddingRight = `calc(${m.paddingRightRatio * 100}% + ${
      (layout.marginRight ?? 0) - base.marginRight
    }px)`

    // Chapter-title size when the book gave us one, so the specimen belongs to
    // the same page as the text under it.
    const specimenSize = m.headingSize ? `${m.headingSize * growth}px` : "2.6em"
    const specimenWeight = m.headingWeight ?? "normal"
    const specimenLetterSpacing = m.headingLetterSpacing ?? "normal"

    const hyphens = typography.hyphenation ? "auto" : "none"

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
  ${fontFace ?? ""}
  html { font-size: ${rootSize}px; -webkit-text-size-adjust: none; }
  body {
    margin: 0;
    padding: 0 ${paddingRight} 0 ${paddingLeft};
    background: ${background};
    color: ${foreground};
    font-family: ${webFontStack(typography.fontFamily)}, Georgia, serif;
    font-size: ${fontSize}px;
    line-height: ${lineHeight};
    /* The passage is deliberately longer than the panel. Clipping it to the
       viewport and fading the last lines out shows the text carries on, and
       gives the loosest settings somewhere to spill into. */
    height: 100vh;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, #000 60%, transparent 96%);
    mask-image: linear-gradient(to bottom, #000 60%, transparent 96%);
    -webkit-user-select: none;
  }
  .specimen {
    margin: 2.2rem 0 2rem 0;
    font-size: ${specimenSize};
    font-weight: ${specimenWeight};
    letter-spacing: ${specimenLetterSpacing};
    line-height: 1;
    text-indent: 0;
  }
  /* Every extracted paragraph carries this class, whatever tag the book used
     for it. Styling only the p tag is the exact blind spot that made the
     alignment setting do nothing in the reader for books that build their
     paragraphs out of divs - no reason to rebuild it here. */
  .st-p {
    margin: 0 0 ${typography.paragraphSpacing}rem 0;
    text-align: ${typography.alignment};
    text-indent: ${typography.paragraphIndent ? 1 : 0}rem;
    -webkit-hyphens: ${hyphens};
    hyphens: ${hyphens};
    -webkit-hyphenate-limit-before: 3;
    -webkit-hyphenate-limit-after: 3;
    -webkit-hyphenate-limit-lines: 2;
    hyphenate-limit-chars: 6 3 3;
    hyphenate-limit-lines: 2;
    hyphenate-limit-zone: 8%;
  }
  .st-p * { text-indent: 0; }
</style>
</head>
<body><div class="specimen">Aa</div>${body}</body>
</html>`
  }, [parsed, typography, layout, foreground, background, fontFace])

  return (
    <View
      className="flex-1 overflow-hidden"
      style={{ backgroundColor: background }}
    >
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        style={{ flex: 1, backgroundColor: background }}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
      />
    </View>
  )
}
