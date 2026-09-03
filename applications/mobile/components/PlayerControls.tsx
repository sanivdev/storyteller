import { Pause, Play, RotateCcw, RotateCw } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  Text,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"

import { defaultPreferences } from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { Storyteller } from "@/modules/readium"
import { useAppSelector } from "@/store/appState"
import { useGetGlobalPreferencesQuery } from "@/store/localApi"
import {
  getIsAudioLoading,
  getIsPlaying,
} from "@/store/selectors/bookshelfSelectors"

/**
 * Glyph sizes.
 *
 * The skip circles are the same lucide icons the old bottom bar used, only
 * larger, with the seconds written inside them. Three attempts at drawing that
 * circle by hand - two from the arc's tangent, one traced off Apple's
 * `gobackward` - all came out wrong on screen; the icon set already had it
 * right.
 */
const SKIP_SIZE = 32
const PLAY_SIZE = 40
/** Touch target around each glyph, well past the 44pt minimum. */
export const HIT_SIZE = 56
/**
 * Gap between two touch targets - not between two glyphs.
 *
 * What the eye sees is much wider: each glyph sits inside a touch target
 * larger than itself, and inside its own box it is drawn smaller still (the
 * circle spans 18 of its 24 units, the triangle 14). Those margins add about
 * 30 pt on top of this number, which is why it is so small.
 */
const GAP = 6
/**
 * How far the row sits above the bottom of the safe area. Zero: the safe area
 * already holds the row clear of the home indicator, and lifting it further
 * only pushed the fade up with it.
 */
export const ROW_LIFT = 0
/**
 * Gap between the last of the text and the top of the glyphs.
 *
 * Its own constant rather than a mirror of the row's bottom margin: the safe
 * area is much taller than what the eye wants here, so mirroring it pushed the
 * fade higher than it should sit.
 */
const TEXT_CLEARANCE = 8
/**
 * Vertical run of the fade itself.
 *
 * It has to clear a line and a half of text at least. Shorter than that and the
 * top of a line is still nearly opaque while its bottom has already gone, which
 * reads as the line being cut rather than fading.
 *
 * The ramp itself is a smoothstep rather than a straight line: a plain two-stop
 * ramp changes slope abruptly where it meets clear and where it meets solid,
 * and the eye reads those two kinks as hard edges - Mach banding, at its worst
 * over black text on white.
 */
const FADE_HEIGHT = 104

/**
 * Skip back / skip forward. Pressing it sends the arrow all the way round once,
 * in the direction of the skip.
 */
function SkipButton({
  forward,
  seconds,
  color,
}: {
  forward: boolean
  seconds: number
  color: string
}) {
  // React Native's own Animated, not Reanimated: Reanimated reads Reduce Motion
  // at startup and would leave these two animations dead on a device that has
  // it on. See STORYTELLER_HANDOFF.md, "les dialogues invisibles".
  const spin = useRef(new Animated.Value(0)).current

  return (
    <Pressable
      accessibilityLabel={`${forward ? "Forward" : "Rewind"} ${seconds} seconds`}
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => {
        spin.setValue(0)
        Animated.timing(spin, {
          toValue: 1,
          duration: 450,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start()
        Storyteller.seekBy(forward ? seconds : -seconds)
      }}
      style={{
        height: HIT_SIZE,
        width: HIT_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          transform: [
            {
              rotate: spin.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", forward ? "360deg" : "-360deg"],
              }),
            },
          ],
        }}
      >
        {forward ? (
          <RotateCw color={color} size={SKIP_SIZE} strokeWidth={1.9} />
        ) : (
          <RotateCcw color={color} size={SKIP_SIZE} strokeWidth={1.9} />
        )}
      </Animated.View>
      <Text
        allowFontScaling={false}
        style={{
          position: "absolute",
          color,
          fontSize: SKIP_SIZE * 0.32,
          fontWeight: "600",
          // The arrow head hangs off the top left of the circle, so the number
          // sits a touch low to stay optically centred inside the ring.
          marginTop: 1,
        }}
      >
        {seconds}
      </Text>
    </Pressable>
  )
}

/**
 * Play / pause.
 *
 * The swap is two steps rather than a cross fade: the outgoing glyph shrinks
 * away, and only then does the incoming one grow in. Both are short enough to
 * read as one movement.
 */
function PlayButton({ color }: { color: string }) {
  const isPlaying = useAppSelector(getIsPlaying)
  const isLoading = useAppSelector(getIsAudioLoading)
  const [shown, setShown] = useState(isPlaying)
  const swap = useRef(new Animated.Value(1)).current

  useEffect(() => {
    if (shown === isPlaying) return

    Animated.sequence([
      Animated.timing(swap, {
        toValue: 0,
        duration: 90,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(swap, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.back(1.6)),
        useNativeDriver: true,
      }),
    ]).start()

    // Halfway through: the outgoing glyph has gone, nothing is on screen yet.
    const swapAt = setTimeout(() => setShown(isPlaying), 90)
    return () => clearTimeout(swapAt)
  }, [isPlaying, shown, swap])

  return (
    <Pressable
      accessibilityLabel={isPlaying ? "Pause" : "Play"}
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => {
        if (isPlaying) {
          Storyteller.pause()
        } else {
          // Matches the old mini player: starting from the buttons does not
          // rewind on its own.
          Storyteller.play(false)
        }
      }}
      style={{
        height: HIT_SIZE,
        width: HIT_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {isLoading ? (
        <ActivityIndicator
          accessibilityLabel="Loading audio"
          accessibilityRole="progressbar"
          size="small"
        />
      ) : (
        <Animated.View
          style={{
            opacity: swap,
            transform: [
              {
                scale: swap.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
              },
            ],
          }}
        >
          {shown ? (
            <Pause color={color} fill={color} size={PLAY_SIZE} />
          ) : (
            <Play color={color} fill={color} size={PLAY_SIZE} />
          )}
        </Animated.View>
      )}
    </Pressable>
  )
}

/** A floor for devices with no home indicator, where the inset is zero. */
function playerControlsRowBottom(safeAreaBottom: number) {
  return Math.max(safeAreaBottom, 12) + ROW_LIFT
}

/**
 * How much of the bottom of the screen the controls and their band cover -
 * the text is fully gone this far up.
 *
 * HIT_SIZE is the touch target, wider than the glyph it holds, so the
 * clearance is measured from the top of that box: the visible gap above the
 * glyphs is a little larger than TEXT_CLEARANCE says.
 *
 * Exported because anything else floating at the bottom of the reader has to
 * clear the same band.
 */
export function playerControlsBandHeight(safeAreaBottom: number) {
  return playerControlsRowBottom(safeAreaBottom) + HIT_SIZE + TEXT_CLEARANCE
}

/**
 * The reader's only audio controls: skip back, play/pause, skip forward,
 * floating at the bottom of the screen over a band where the text fades out
 * into the page colour.
 *
 * There is no scrubber and nothing to hide. In this app the audio follows the
 * eye - the reader scrolls, finds a passage and double taps it to start the
 * narration there - so a position slider had nothing to offer that the page
 * itself does not already show.
 */
export function PlayerControls() {
  const insets = useSafeAreaInsets()
  const { foreground, background } = useColorTheme()

  const { data: globalPrefs } = useGetGlobalPreferencesQuery()
  // Global preferences load asynchronously; fall back to the defaults so the
  // buttons still skip a sensible amount on the very first render.
  const rewindSeconds =
    globalPrefs?.skipIntervals?.rewind ??
    defaultPreferences.skipIntervals.rewind
  const forwardSeconds =
    globalPrefs?.skipIntervals?.forward ??
    defaultPreferences.skipIntervals.forward

  const rowBottom = playerControlsRowBottom(insets.bottom)
  const solidHeight = playerControlsBandHeight(insets.bottom)

  return (
    <>
      <View
        // The band paints over the text, so it must not take touches: an edge
        // tap at the bottom of a chapter still has to reach the page.
        pointerEvents="none"
        style={{
          position: "absolute",
          zIndex: 3,
          right: 0,
          bottom: 0,
          left: 0,
          height: solidHeight,
          backgroundColor: background,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          zIndex: 3,
          right: 0,
          bottom: solidHeight,
          left: 0,
          height: FADE_HEIGHT,
        }}
      >
        {/* The gradient covers the fade alone - the solid part is the plain
            view above - so these offsets are the ramp itself and never have to
            be rescaled against a band whose height depends on the safe area. */}
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="readerBottomFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.0000" stopColor={background} stopOpacity="0" />
              <Stop
                offset="0.0833"
                stopColor={background}
                stopOpacity="0.0197"
              />
              <Stop
                offset="0.1667"
                stopColor={background}
                stopOpacity="0.0741"
              />
              <Stop
                offset="0.2500"
                stopColor={background}
                stopOpacity="0.1563"
              />
              <Stop
                offset="0.3333"
                stopColor={background}
                stopOpacity="0.2593"
              />
              <Stop
                offset="0.4167"
                stopColor={background}
                stopOpacity="0.3762"
              />
              <Stop offset="0.5000" stopColor={background} stopOpacity="0.5" />
              <Stop
                offset="0.5833"
                stopColor={background}
                stopOpacity="0.6238"
              />
              <Stop
                offset="0.6667"
                stopColor={background}
                stopOpacity="0.7407"
              />
              <Stop
                offset="0.7500"
                stopColor={background}
                stopOpacity="0.8438"
              />
              <Stop
                offset="0.8333"
                stopColor={background}
                stopOpacity="0.9259"
              />
              <Stop
                offset="0.9167"
                stopColor={background}
                stopOpacity="0.9803"
              />
              <Stop offset="1.0000" stopColor={background} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="url(#readerBottomFade)"
          />
        </Svg>
      </View>

      <View
        // box-none: only the three glyphs take touches.
        pointerEvents="box-none"
        style={{
          position: "absolute",
          zIndex: 4,
          right: 0,
          bottom: rowBottom,
          left: 0,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: GAP,
        }}
      >
        <SkipButton
          forward={false}
          seconds={rewindSeconds}
          color={foreground}
        />
        <PlayButton color={foreground} />
        <SkipButton forward seconds={forwardSeconds} color={foreground} />
      </View>
    </>
  )
}
