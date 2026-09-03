import {
  type GlassEffectStyleConfig,
  GlassView,
  type GlassStyle,
  isLiquidGlassAvailable,
} from "expo-glass-effect"
import { type ReactNode, createContext, useContext, useState } from "react"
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

/**
 * True when the surrounding bar is a `GlassBar`, whose own glass answers the
 * touch. A button inside one must not draw a material of its own.
 */
const GlassBarContext = createContext(false)

interface GlassBarProps {
  children?: ReactNode
  style?: StyleProp<ViewStyle> | undefined
  fallbackColor?: string
}

/**
 * A glass bar that answers a press on its buttons itself.
 *
 * `isInteractive` sets `UIGlassEffect.isInteractive` on the bar's own
 * material, so UIKit owns the whole response - where it lights up, how far it
 * spreads, how it follows the finger and how it settles. Nothing here draws
 * it, which is the point: a highlight we painted ourselves would sit on top of
 * the material instead of being part of it, and would not touch the glass's
 * own refraction or its specular edge.
 *
 * The buttons inside deliberately carry no glass. A material nested inside the
 * bar's material is two materials stacked, and reads as a grey slab on the
 * glyph rather than as a bar lighting up.
 */
export function GlassBar({
  children,
  style,
  fallbackColor = "rgba(120,120,128,0.24)",
}: GlassBarProps) {
  return (
    <GlassSurface isInteractive style={style} fallbackColor={fallbackColor}>
      <GlassBarContext.Provider value={true}>
        {children}
      </GlassBarContext.Provider>
    </GlassSurface>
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
 * An icon button for a glass bar.
 *
 * Inside a `GlassBar` it is a bare pressable: the bar's own interactive glass
 * is the feedback. Outside one there is no material to react, so it falls back
 * to a glass capsule that appears under the finger.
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
  const inBar = useContext(GlassBarContext)

  const pressable = (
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
        // Real glass answers the touch on its own; dimming the glyph on top of
        // it would double the feedback. Without glass, this is all there is.
        opacity: disabled ? 0.4 : !glassAvailable && pressed ? 0.5 : 1,
      }}
    >
      {children}
    </Pressable>
  )

  if (inBar) return pressable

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
      {pressable}
    </GlassSurface>
  )
}
