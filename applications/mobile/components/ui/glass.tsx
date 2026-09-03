import {
  type GlassEffectStyleConfig,
  GlassView,
  type GlassStyle,
  isLiquidGlassAvailable,
} from "expo-glass-effect"
import { type ReactNode, useState } from "react"
import { Pressable, type StyleProp, View, type ViewStyle } from "react-native"

/**
 * Liquid Glass is only available on iOS 26+; everywhere else `GlassView`
 * degrades to a plain `View`, so we paint a translucent fallback ourselves.
 */
export const glassAvailable = isLiquidGlassAvailable()

interface GlassSurfaceProps {
  children?: ReactNode
  style?: StyleProp<ViewStyle> | undefined
  /** Fallback background used when Liquid Glass isn't available. */
  fallbackColor?: string
  isInteractive?: boolean
  /**
   * Material to ask UIKit for. `none` paints no material at all, leaving the
   * surface transparent - what is behind it shows through untouched.
   *
   * This is not the same axis as Settings > Display & Brightness > Liquid
   * Glass (Clear / Tinted). That one is a system-wide appearance preference
   * UIKit applies on top of whichever style we request here.
   */
  glassStyle?: GlassStyle | GlassEffectStyleConfig
}

export function GlassSurface({
  children,
  style,
  fallbackColor = "rgba(120,120,128,0.24)",
  isInteractive = false,
  glassStyle = "regular",
}: GlassSurfaceProps) {
  const plainStyle =
    typeof glassStyle === "string" ? glassStyle : glassStyle.style

  if (!glassAvailable) {
    return (
      <View
        style={[
          { backgroundColor: plainStyle === "none" ? undefined : fallbackColor },
          style,
        ]}
      >
        {children}
      </View>
    )
  }

  return (
    <GlassView
      glassEffectStyle={glassStyle}
      isInteractive={isInteractive}
      style={style}
    >
      {children}
    </GlassView>
  )
}

interface GlassIconButtonProps {
  accessibilityLabel: string
  children: ReactNode
  onPress?: (() => void) | undefined
  disabled?: boolean
  size?: number
  /** Defaults to `size`. Widen it for buttons that hold text, not a glyph. */
  width?: number
}

/**
 * An icon button that reacts to touch the way UIKit's own bar buttons do.
 *
 * At rest there is no material at all - only the glyph, sitting on the bar's
 * own glass. A second material stacked on the bar reads as a grey slab, which
 * is not what Apple draws inside a toolbar.
 *
 * The press feedback is not ours: the capsule is a real `UIGlassEffect` that
 * UIKit fades in and out, and `isInteractive` lets it answer the finger while
 * it is there. Deliberately not a Reanimated imitation - an imitation would
 * also be an animation, and animations are switched off on a device with
 * Reduce Motion enabled.
 */
export function GlassIconButton({
  accessibilityLabel,
  children,
  onPress,
  disabled = false,
  size = 40,
  width,
}: GlassIconButtonProps) {
  const boxWidth = width ?? size
  const [pressed, setPressed] = useState(false)

  return (
    <GlassSurface
      isInteractive
      glassStyle={
        pressed && !disabled
          ? { style: "clear", animate: true, animationDuration: 0.12 }
          : { style: "none", animate: true, animationDuration: 0.22 }
      }
      fallbackColor="transparent"
      style={{ height: size, width: boxWidth, borderRadius: size / 2 }}
    >
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={{
          height: size,
          width: boxWidth,
          alignItems: "center",
          justifyContent: "center",
          // With real glass the capsule is the feedback; dimming on top of it
          // would double it. Without glass, this is the only feedback left.
          opacity: disabled ? 0.4 : !glassAvailable && pressed ? 0.5 : 1,
        }}
      >
        {children}
      </Pressable>
    </GlassSurface>
  )
}
