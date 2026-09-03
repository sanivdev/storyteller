import { Pause, Play } from "lucide-react-native"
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
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg"

import { defaultPreferences } from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { Storyteller } from "@/modules/readium"
import { useAppSelector } from "@/store/appState"
import { useGetGlobalPreferencesQuery } from "@/store/localApi"
import {
  getIsAudioLoading,
  getIsPlaying,
} from "@/store/selectors/bookshelfSelectors"

/** Glyph sizes. The play triangle is the larger of the two, as on ElevenReader. */
const SKIP_SIZE = 32
const PLAY_SIZE = 40
/** Touch target around each glyph, well past the 44pt minimum. */
const HIT_SIZE = 56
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
const ROW_LIFT = 0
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

/*
 * Geometry of the skip glyph, in its 24x24 box.
 *
 * Angles are degrees from twelve o'clock, turning clockwise, so the gap in the
 * circle straddles the top. The arrow head is worked out from the arc rather
 * than written down as coordinates: an end at 30 degrees has a tangent tilted
 * by 30 degrees, and a head drawn flat there points somewhere the circle does
 * not go. That is what made the first version look broken.
 */
const CENTRE = 12
const RADIUS = 8.2
/** Half the opening at the top - the head sits at each end of it. */
const GAP_ANGLE = 30
const HEAD_LENGTH = 6
const HEAD_HALF_WIDTH = 2.2
/** How much of the head sits past the end of the arc rather than behind it. */
const HEAD_AHEAD = 0.75

function onCircle(degrees: number) {
  const radians = (degrees * Math.PI) / 180
  return {
    x: CENTRE + RADIUS * Math.sin(radians),
    y: CENTRE - RADIUS * Math.cos(radians),
  }
}

function point(degrees: number) {
  const { x, y } = onCircle(degrees)
  return `${x.toFixed(3)} ${y.toFixed(3)}`
}

/**
 * A triangle straddling the end of the arc, pointing the way the skip travels.
 *
 * Its base crosses the arc radially, so it reads as the arc's own tip rather
 * than as something stuck on the end of it - the same build as Apple's
 * `gobackward`.
 */
function arrowHead(forward: boolean) {
  // The head caps the end the movement travels TOWARDS, which is the far side
  // of the opening: going anticlockwise from the right-hand end crosses the gap
  // leftwards, so a rewind is marked on the right and points left. Putting it on
  // the near end instead drew an arrow leaving the circle, which is what looked
  // wrong.
  const end = forward ? -GAP_ANGLE : GAP_ANGLE
  const radians = (end * Math.PI) / 180
  // Tangent, in the direction the arrow travels: clockwise for a forward skip,
  // anticlockwise for a rewind.
  const way = forward ? 1 : -1
  const tx = way * Math.cos(radians)
  const ty = way * Math.sin(radians)
  const { x, y } = onCircle(end)

  const tip = [
    x + tx * HEAD_LENGTH * HEAD_AHEAD,
    y + ty * HEAD_LENGTH * HEAD_AHEAD,
  ]
  const base = [
    x - tx * HEAD_LENGTH * (1 - HEAD_AHEAD),
    y - ty * HEAD_LENGTH * (1 - HEAD_AHEAD),
  ]

  return [
    `M ${tip[0]!.toFixed(3)} ${tip[1]!.toFixed(3)}`,
    `L ${(base[0]! - ty * HEAD_HALF_WIDTH).toFixed(3)} ${(base[1]! + tx * HEAD_HALF_WIDTH).toFixed(3)}`,
    `L ${(base[0]! + ty * HEAD_HALF_WIDTH).toFixed(3)} ${(base[1]! - tx * HEAD_HALF_WIDTH).toFixed(3)}`,
    "Z",
  ].join(" ")
}

/**
 * A circle with an arrow head on it and the skip amount at its centre, drawn
 * rather than picked from an icon set: Apple ships `gobackward.15` and friends
 * only for a handful of fixed values, and the skip interval here is whatever
 * the reader put in Settings.
 *
 * The circle and its arrow head live in the SVG; the number is a sibling text
 * on top. That split is what lets the arrow spin without taking the number
 * with it.
 */
function SkipGlyph({
  forward,
  color,
  size,
}: {
  forward: boolean
  color: string
  size: number
}) {
  const arc = `M ${point(GAP_ANGLE)} A ${RADIUS} ${RADIUS} 0 1 1 ${point(-GAP_ANGLE)}`
  const head = arrowHead(forward)

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={arc}
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        fill="none"
      />
      <Path d={head} fill={color} />
    </Svg>
  )
}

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
        <SkipGlyph forward={forward} color={color} size={SKIP_SIZE} />
      </Animated.View>
      <Text
        allowFontScaling={false}
        style={{
          position: "absolute",
          color,
          fontSize: SKIP_SIZE * 0.34,
          fontWeight: "600",
          // The gap in the circle is at the top, so the number sits a touch low
          // to stay optically centred in what is left of it.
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

  // A floor for devices with no home indicator, where the inset is zero.
  const rowBottom = Math.max(insets.bottom, 12) + ROW_LIFT
  // The text is fully gone this far up. HIT_SIZE is the touch target, wider
  // than the glyph it holds, so the clearance is measured from the top of that
  // box - the visible gap above the glyphs is a little larger than it says.
  const solidHeight = rowBottom + HIT_SIZE + TEXT_CLEARANCE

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
