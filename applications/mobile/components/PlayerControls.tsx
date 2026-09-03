import { Pause, Play, RotateCcw, RotateCw } from "lucide-react-native"
import { ActivityIndicator, Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { defaultPreferences } from "@/database/preferencesTypes"
import { useColorTheme } from "@/hooks/useColorTheme"
import { Storyteller } from "@/modules/readium"
import { useAppSelector } from "@/store/appState"
import { useGetGlobalPreferencesQuery } from "@/store/localApi"
import {
  getIsAudioLoading,
  getIsPlaying,
} from "@/store/selectors/bookshelfSelectors"

import { GlassSurface } from "./ui/glass"
import { Icon } from "./ui/icon"

const SKIP_SIZE = 52
const PLAY_SIZE = 64

type ControlProps = {
  accessibilityLabel: string
  size: number
  onPress: () => void
  children: React.ReactNode
}

/**
 * One floating control.
 *
 * Each button is its own glass surface, which is exactly the case where
 * `isInteractive` is right: the material that lights up is the button, so the
 * glow lands where the finger is. That is the opposite of a button sitting
 * inside a glass bar, where a second material would read as a grey slab on the
 * glyph - see `GlassBar` in `ui/glass.tsx`.
 */
function Control({
  accessibilityLabel,
  size,
  onPress,
  children,
}: ControlProps) {
  return (
    <GlassSurface
      isInteractive
      style={{ height: size, width: size, borderRadius: size / 2 }}
    >
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        onPress={onPress}
        style={{
          height: size,
          width: size,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {children}
      </Pressable>
    </GlassSurface>
  )
}

/**
 * The reader's only audio controls: skip back, play/pause, skip forward,
 * floating over the text at the bottom of the screen.
 *
 * There is no scrubber and nothing to hide. In this app the audio follows the
 * eye - the reader scrolls, finds a passage and double taps it to start the
 * narration there - so a position slider had nothing to offer that the page
 * itself does not already show.
 */
export function PlayerControls() {
  const insets = useSafeAreaInsets()
  const { foreground } = useColorTheme()
  const isPlaying = useAppSelector(getIsPlaying)
  const isLoading = useAppSelector(getIsAudioLoading)

  const { data: globalPrefs } = useGetGlobalPreferencesQuery()
  // Global preferences load asynchronously; fall back to the defaults so the
  // buttons still skip a sensible amount on the very first render.
  const rewindSeconds =
    globalPrefs?.skipIntervals?.rewind ??
    defaultPreferences.skipIntervals.rewind
  const forwardSeconds =
    globalPrefs?.skipIntervals?.forward ??
    defaultPreferences.skipIntervals.forward

  return (
    <View
      // box-none: only the three buttons take touches. Everything between and
      // around them belongs to the page underneath.
      pointerEvents="box-none"
      style={{
        position: "absolute",
        // Above the WebView, like the top bar.
        zIndex: 3,
        right: 0,
        bottom: Math.max(insets.bottom, 12),
        left: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 20,
      }}
    >
      <Control
        accessibilityLabel={`Rewind ${rewindSeconds} seconds`}
        size={SKIP_SIZE}
        onPress={() => {
          Storyteller.seekBy(-rewindSeconds)
        }}
      >
        <Icon as={RotateCcw} size={24} />
      </Control>

      <Control
        accessibilityLabel={isPlaying ? "Pause" : "Play"}
        size={PLAY_SIZE}
        onPress={() => {
          if (isPlaying) {
            Storyteller.pause()
          } else {
            // Matches the old mini player: starting from the buttons does not
            // rewind on its own.
            Storyteller.play(false)
          }
        }}
      >
        {isLoading ? (
          <ActivityIndicator
            accessibilityLabel="Loading audio"
            accessibilityRole="progressbar"
            size={28}
          />
        ) : (
          <Icon as={isPlaying ? Pause : Play} fill={foreground} size={28} />
        )}
      </Control>

      <Control
        accessibilityLabel={`Forward ${forwardSeconds} seconds`}
        size={SKIP_SIZE}
        onPress={() => {
          Storyteller.seekBy(forwardSeconds)
        }}
      >
        <Icon as={RotateCw} size={24} />
      </Control>
    </View>
  )
}
