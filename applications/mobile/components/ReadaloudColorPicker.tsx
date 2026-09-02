import { ChevronDown } from "lucide-react-native"
import { useState } from "react"
import { View } from "react-native"
import {
  ReanimatedLogLevel,
  configureReanimatedLogger,
} from "react-native-reanimated"
import BaseColorPicker, {
  HueSlider,
  InputWidget as BaseInputWidget,
  Panel1,
  Preview,
  Swatches,
} from "reanimated-color-picker"
import { withUniwind } from "uniwind"

import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icon"
import { Text } from "@/components/ui/text"

import { useReaderFormSheetScrollPaddingBottom } from "./toolbarItems/readerFormSheetLayout"

const ColorPicker = withUniwind(BaseColorPicker)

const InputWidget = withUniwind(BaseInputWidget)

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false, // Reanimated runs in strict mode by default
})

/**
 * The library ships 25 swatches, which wrap onto four rows and eat more height
 * than the saturation panel itself. One row keeps the shortcut without pushing
 * the sheet past the screen on a phone running display zoom.
 */
const SWATCH_COLORS = [
  "#ffff00",
  "#ffa500",
  "#ff4500",
  "#e0115f",
  "#8a2be2",
  "#1e90ff",
  "#2e8b57",
  "#808080",
]

interface Props {
  initialValue: string
  onClose: () => void
  onSave: (value: string) => void
}

export function ReadaloudColorPicker({ initialValue, onClose, onSave }: Props) {
  const [value, setValue] = useState(initialValue)
  const paddingBottom = useReaderFormSheetScrollPaddingBottom()

  return (
    <View className="bg-background" style={{ paddingBottom }}>
      <View className="mb-2 w-full flex-row items-center px-4 pt-3">
        <Button
          accessibilityLabel="Close highlight color"
          variant="ghost"
          size="icon"
          onPress={onClose}
        >
          <Icon as={ChevronDown} size={24} />
        </Button>
      </View>
      <Text variant="h2" className="mx-6 mb-4 text-center">
        Highlight color
      </Text>
      <ColorPicker
        className="mx-6 gap-3"
        value={value}
        onChange={(result) => {
          setValue(result.hex)
        }}
      >
        <Preview />
        {/* The thumb straddles the panel edge to mark the exact colour, so it
            has to be allowed to spill out: the panel's borderRadius otherwise
            clips it into a half-moon in the corners. */}
        <Panel1 style={{ height: 220, overflow: "visible" }} />
        <HueSlider style={{ overflow: "visible" }} />
        <Swatches colors={SWATCH_COLORS} />
        <InputWidget
          iconColorClassName="text-foreground"
          inputClassName="border-secondary text-foreground"
          inputTitleClassName="text-foreground"
        />
      </ColorPicker>
      <Button
        accessibilityLabel="Save highlight color"
        className="mx-6 mt-1 self-center"
        onPress={() => {
          onSave(value.slice(0, 7))
        }}
      >
        <Text>Save</Text>
      </Button>
    </View>
  )
}
