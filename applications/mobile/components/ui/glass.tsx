import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect"
import type { ReactNode } from "react"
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
}

export function GlassSurface({
  children,
  style,
  fallbackColor = "rgba(120,120,128,0.24)",
  isInteractive = false,
}: GlassSurfaceProps) {
  if (!glassAvailable) {
    return (
      <View style={[{ backgroundColor: fallbackColor }, style]}>
        {children}
      </View>
    )
  }

  return (
    <GlassView
      glassEffectStyle="regular"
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
  size?: number
}

export function GlassIconButton({
  accessibilityLabel,
  children,
  onPress,
  size = 44,
}: GlassIconButtonProps) {
  return (
    <GlassSurface
      isInteractive
      style={{
        height: size,
        width: size,
        borderRadius: size / 2,
        overflow: "hidden",
      }}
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
