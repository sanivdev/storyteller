import { Host as BaseHost } from "@expo/ui"
import { Switch as BaseComposeSwitch } from "@expo/ui/jetpack-compose"
import { testID as composeTestID } from "@expo/ui/jetpack-compose/modifiers"
import { type ComponentProps } from "react"
import {
  type ColorValue,
  Platform,
  Switch as RNSwitch,
  View,
} from "react-native"
import { useCSSVariable, withUniwind } from "uniwind"

import { cn } from "@/lib/utils"

type AndroidSwitchProps = ComponentProps<typeof BaseComposeSwitch> & {
  checkedBorderColor?: ColorValue | undefined
  checkedThumbColor?: ColorValue | undefined
  checkedTrackColor?: ColorValue | undefined
}

type Props = {
  accessibilityLabel?: string | undefined
  checked: boolean
  className?: string | undefined
  disabled?: boolean | undefined
  onCheckedChange: (checked: boolean) => void
  testID?: string | undefined
}

const Host = withUniwind(BaseHost)

function BaseAndroidSwitch({
  checkedBorderColor,
  checkedThumbColor,
  checkedTrackColor,
  colors,
  ...props
}: AndroidSwitchProps) {
  const switchColors = {
    ...colors,
    ...(checkedBorderColor ? { checkedBorderColor } : {}),
    ...(checkedThumbColor ? { checkedThumbColor } : {}),
    ...(checkedTrackColor ? { checkedTrackColor } : {}),
  }

  return (
    <BaseComposeSwitch
      {...props}
      {...(Object.keys(switchColors).length ? { colors: switchColors } : {})}
    />
  )
}

const AndroidSwitch = withUniwind(BaseAndroidSwitch, {
  checkedBorderColor: {
    fromClassName: "checkedBorderColorClassName",
    styleProperty: "borderColor",
  },
  checkedThumbColor: {
    fromClassName: "checkedThumbColorClassName",
    styleProperty: "color",
  },
  checkedTrackColor: {
    fromClassName: "checkedTrackColorClassName",
    styleProperty: "backgroundColor",
  },
})

export function Switch({
  accessibilityLabel,
  checked,
  className,
  disabled,
  onCheckedChange,
  testID,
}: Props) {
  const primaryColor = useCSSVariable("--color-primary") as string

  const androidSwitchModifiers =
    Platform.OS === "android" && testID ? [composeTestID(testID)] : []

  // iOS renders React Native's own Switch rather than the SwiftUI one hosted
  // by @expo/ui. The hosted view reports its size back to the layout a frame
  // or more late, and until it does the row lines the switch up against an
  // empty box: it sits half a switch too high and its right end is clipped,
  // then snaps into place once something forces a relayout. How late that
  // happens depends on the surrounding layout, which is why the very same
  // rows were correct inside the reader's Appearance sheet and wrong on the
  // Settings screen. React Native's Switch is the same UISwitch with a
  // measured intrinsic size, so the row is right on the first frame.
  if (Platform.OS !== "android") {
    return (
      <View
        className={cn(
          "shrink-0 justify-center",
          disabled ? "opacity-50" : "opacity-100",
          className,
        )}
      >
        <RNSwitch
          accessibilityLabel={accessibilityLabel}
          value={checked}
          onValueChange={onCheckedChange}
          disabled={disabled ?? false}
          trackColor={{ true: primaryColor }}
          {...(testID ? { testID } : {})}
        />
      </View>
    )
  }

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled: disabled ?? false }}
      className={cn(
        "shrink-0",
        disabled ? "opacity-50" : "opacity-100",
        className,
      )}
    >
      <Host matchContents className="self-center">
        <AndroidSwitch
          value={checked}
          onCheckedChange={onCheckedChange}
          enabled={!disabled}
          checkedBorderColorClassName="border-primary"
          checkedThumbColorClassName="text-primary-foreground"
          checkedTrackColorClassName="bg-primary"
          modifiers={androidSwitchModifiers}
        />
      </Host>
    </View>
  )
}
