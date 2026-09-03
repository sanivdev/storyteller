import { Play } from "lucide-react-native"
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { useColorTheme } from "@/hooks/useColorTheme"

import { HIT_SIZE, ROW_LIFT } from "./PlayerControls"
import { GlassSurface } from "./ui/glass"

const HEIGHT = 44
/** Between the pill and the top of the three player glyphs. */
const CLEARANCE = 12

type Props = {
  onPress: () => void
}

/**
 * The offer a single tap on a sentence puts up: the audio can start there, but
 * only if the reader says so.
 *
 * It sits at a fixed place above the player controls rather than next to the
 * sentence it belongs to. Anchoring it to the text would mean following that
 * text's coordinates through every frame of a scroll, and a button that slides
 * with the page is a hard thing to aim at. The pale mark on the sentence is
 * what says which passage this is about.
 *
 * It appears without an animation of its own. An entry animation on opacity or
 * scale is exactly what a glass material cannot survive: opacity below 1 makes
 * the subtree composite offscreen, and the material then has nothing to sample,
 * so the pill came up as glass or as a hole depending on where the animation
 * happened to be. UIKit animates its own material through `glassStyle`
 * (`animate: true`) - which is how `GlassIconButton` does it - and nothing here
 * should animate around it.
 */
export function PlayFromHereButton({ onPress }: Props) {
  const insets = useSafeAreaInsets()
  const { foreground } = useColorTheme()

  const rowBottom = Math.max(insets.bottom, 12) + ROW_LIFT

  return (
    <View
      // box-none: the pill takes touches, the space around it belongs to the
      // page underneath.
      pointerEvents="box-none"
      style={{
        position: "absolute",
        zIndex: 5,
        right: 0,
        left: 0,
        bottom: rowBottom + HIT_SIZE + CLEARANCE,
        alignItems: "center",
      }}
    >
      <GlassSurface
        isInteractive
        style={{ height: HEIGHT, borderRadius: HEIGHT / 2 }}
        fallbackColor="rgba(120,120,128,0.32)"
      >
        <Pressable
          accessibilityLabel="Play from here"
          accessibilityRole="button"
          onPress={onPress}
          style={{
            height: HEIGHT,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 18,
          }}
        >
          <Play size={16} color={foreground} fill={foreground} />
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            style={{ color: foreground, fontSize: 15, fontWeight: "600" }}
          >
            Play from here
          </Text>
        </Pressable>
      </GlassSurface>
    </View>
  )
}
