import { useRouter } from "expo-router"
import { ChevronDown } from "lucide-react-native"
import { useState } from "react"
import { View } from "react-native"
import { ScrollView } from "react-native-gesture-handler"
import {
  ReanimatedLogLevel,
  configureReanimatedLogger,
} from "react-native-reanimated"
import BaseColorPicker, {
  HueSlider,
  InputWidget as BaseInputWidget,
  Panel1,
  Preview,
} from "reanimated-color-picker"
import { withUniwind } from "uniwind"

import { type ColorTheme } from "@/database/preferencesTypes"
import { isDarkColor } from "@/lib/colorTheme"

import { Group } from "./ui/Group"
import { Button } from "./ui/button"
import { Icon } from "./ui/icon"
import { Input } from "./ui/input"
import { Text } from "./ui/text"

const ColorPicker = withUniwind(BaseColorPicker)

const InputWidget = withUniwind(BaseInputWidget)

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false, // Reanimated runs in strict mode by default
})

interface Props {
  initialTheme: ColorTheme
  existingNames: string[]
  onSave: (theme: ColorTheme) => void
}

export function CustomThemeEditor({
  initialTheme,
  existingNames,
  onSave,
}: Props) {
  const router = useRouter()

  const [foreground, setForeground] = useState(initialTheme.foreground)
  const [background, setBackground] = useState(initialTheme.background)
  const [name, setName] = useState(initialTheme.name)

  const trimmedName = name.trim()
  const isDuplicateName = existingNames.some((n) => n === trimmedName)

  return (
    <>
      <View className="bg-background w-full flex-row items-center px-4 pb-4">
        <Button
          accessibilityLabel="Close custom theme editor"
          variant="ghost"
          size="icon"
          onPress={() => {
            router.back()
          }}
        >
          <Icon as={ChevronDown} size={24} />
        </Button>
      </View>
      <ScrollView
        className="flex-1"
        style={{ backgroundColor: background }}
        contentContainerClassName="gap-4 pb-safe px-6"
      >
        <Text variant="h2" style={{ color: foreground }}>
          Custom theme
        </Text>
        <Text className="text-lg" style={{ color: foreground }}>
          Theme name
        </Text>
        <Input
          accessibilityLabel="Theme name"
          value={name}
          onChangeText={setName}
          style={{ color: foreground }}
        />
        {isDuplicateName && (
          <Text className="text-sm" style={{ color: foreground }}>
            A theme named “{trimmedName}” already exists. Choose a different
            name.
          </Text>
        )}
        <Text
          className="mt-4 self-center text-lg"
          style={{ color: foreground }}
        >
          Foreground color
        </Text>
        <ColorPicker
          className="mx-auto mb-4 w-62.5 gap-2"
          value={foreground}
          onChange={(result) => {
            setForeground(result.hex)
          }}
        >
          <Preview />
          <Panel1 style={{ overflow: "visible" }} />
          <HueSlider style={{ overflow: "visible" }} />
          <InputWidget
            iconColor={foreground}
            inputStyle={{
              color: foreground,
            }}
            inputClassName="border-secondary"
            inputTitleStyle={{ color: foreground }}
          />
        </ColorPicker>
        <Text className="self-center text-lg" style={{ color: foreground }}>
          Background color
        </Text>
        <ColorPicker
          className="m-auto w-62.5 gap-2"
          value={background}
          onChange={(result) => {
            setBackground(result.hex)
          }}
        >
          <Preview />
          <Panel1 style={{ overflow: "visible" }} />
          <HueSlider style={{ overflow: "visible" }} />
          <InputWidget
            iconColor={foreground}
            inputStyle={{
              color: foreground,
            }}
            inputClassName="border-secondary"
            inputTitleStyle={{ color: foreground }}
          />
        </ColorPicker>
        <Group className="justify-end">
          <Button
            accessibilityLabel="Save custom theme"
            className="mb-6 w-full"
            disabled={!trimmedName || isDuplicateName}
            onPress={() => {
              onSave({
                name: trimmedName,
                // Read off the background rather than asked for: whether a
                // theme is dark is a property of the colour that was picked,
                // and asking was one more thing to get wrong.
                isDark: isDarkColor(background),
                foreground: foreground.slice(0, 7),
                background: background.slice(0, 7),
              })
            }}
          >
            <Text>Save</Text>
          </Button>
        </Group>
      </ScrollView>
    </>
  )
}
