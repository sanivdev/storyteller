import {
  type GlassEffectStyleConfig,
  GlassView,
  type GlassStyle,
  isLiquidGlassAvailable,
} from "expo-glass-effect"
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  Animated,
  Pressable,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"
import { useCSSVariable } from "uniwind"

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

interface GlassBarContextValue {
  rootRef: React.RefObject<View | null>
  setGlow: (target: { x: number; y: number } | null) => void
}

const GlassBarContext = createContext<GlassBarContextValue | null>(null)

interface GlassBarProps {
  children?: ReactNode
  style?: StyleProp<ViewStyle> | undefined
  fallbackColor?: string
  /** Peak opacity of the glow at the centre of the pressed button. */
  glowOpacity?: number
}

/**
 * A glass bar that answers a button press by lighting up around that button.
 *
 * This is the press feedback UIKit gives inside its own bars: nothing is drawn
 * on the button itself, the surface it sits on brightens in a soft radial
 * falloff centred on the finger. A capsule behind the glyph is what Apple uses
 * for standalone floating buttons, not for a button inside a bar - stacking a
 * second material on the bar's glass just reads as a grey slab.
 *
 * The gradient is drawn in the bar, not in the button, which is why the button
 * has to report where it is: `GlassIconButton` measures itself against
 * `rootRef` on press and hands back its centre.
 *
 * The fade uses React Native's own `Animated`, deliberately not Reanimated:
 * Reanimated reads Reduce Motion at startup and would leave the glow stuck at
 * its starting opacity on a device that has it enabled.
 */
export function GlassBar({
  children,
  style,
  fallbackColor = "rgba(120,120,128,0.24)",
  glowOpacity = 0.14,
}: GlassBarProps) {
  const rootRef = useRef<View | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  // Kept after release so the glow has something to fade out from.
  const [glowAt, setGlowAt] = useState<{ x: number; y: number } | null>(null)
  const [lit, setLit] = useState(false)
  const opacity = useRef(new Animated.Value(0)).current
  const color = (useCSSVariable("--color-foreground") as string) ?? "#000000"

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: lit ? 1 : 0,
      duration: lit ? 110 : 240,
      useNativeDriver: true,
    }).start()
  }, [lit, opacity])

  const context = useMemo<GlassBarContextValue>(
    () => ({
      rootRef,
      setGlow: (target) => {
        if (target) {
          setGlowAt(target)
          setLit(true)
        } else {
          setLit(false)
        }
      },
    }),
    [],
  )

  const body = (
    <View
      ref={rootRef}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout
        setSize((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height },
        )
      }}
    >
      {glowAt && size.width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity }]}
        >
          <Svg width={size.width} height={size.height}>
            <Defs>
              <RadialGradient
                id="glassBarGlow"
                cx={glowAt.x}
                cy={glowAt.y}
                r={Math.max(size.height * 1.8, 110)}
                gradientUnits="userSpaceOnUse"
              >
                <Stop offset="0" stopColor={color} stopOpacity={glowOpacity} />
                <Stop
                  offset="0.55"
                  stopColor={color}
                  stopOpacity={glowOpacity * 0.35}
                />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={size.width}
              height={size.height}
              fill="url(#glassBarGlow)"
            />
          </Svg>
        </Animated.View>
      )}
      <GlassBarContext.Provider value={context}>
        {children}
      </GlassBarContext.Provider>
    </View>
  )

  return (
    <GlassSurface style={style} fallbackColor={fallbackColor}>
      {body}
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
 * Inside a `GlassBar` it draws no material of its own: it reports its centre
 * and the bar lights up around it. That is the only place this component is
 * meant to live; elsewhere it falls back to a capsule that appears on press,
 * because there is no bar to light up.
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
  const bar = useContext(GlassBarContext)
  const ref = useRef<View | null>(null)

  const light = (on: boolean) => {
    if (!bar || disabled) return
    if (!on) {
      bar.setGlow(null)
      return
    }
    const node = ref.current
    const root = bar.rootRef.current
    if (!node || !root) return
    // Measured against the bar, not the window: the two only coincide when the
    // bar happens to start at the top left of the screen, and that is a
    // property of the caller's layout, not of this component.
    node.measureLayout(root, (x, y, w, h) => {
      bar.setGlow({ x: x + w / 2, y: y + h / 2 })
    })
  }

  const glassStyle: GlassStyle | GlassEffectStyleConfig = bar
    ? "none"
    : pressed && !disabled
      ? { style: "clear", animate: true, animationDuration: 0.12 }
      : { style: "none", animate: true, animationDuration: 0.22 }

  return (
    <GlassSurface
      isInteractive={!bar}
      glassStyle={glassStyle}
      fallbackColor="transparent"
      style={{ height: size, width: boxWidth, borderRadius: size / 2 }}
    >
      <Pressable
        ref={ref}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => {
          setPressed(true)
          light(true)
        }}
        onPressOut={() => {
          setPressed(false)
          light(false)
        }}
        style={{
          height: size,
          width: boxWidth,
          alignItems: "center",
          justifyContent: "center",
          // The bar's glow is the feedback; dimming the glyph on top of it
          // would double it. Without glass there is nothing else, so dim.
          opacity: disabled ? 0.4 : !glassAvailable && pressed ? 0.5 : 1,
        }}
      >
        {children}
      </Pressable>
    </GlassSurface>
  )
}
