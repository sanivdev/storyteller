import { skipToken } from "@reduxjs/toolkit/query"
import deepmerge from "deepmerge"
import { dequal } from "dequal"
import { Link, useRouter } from "expo-router"
import { useMemo } from "react"
import { Pressable, StyleSheet, View } from "react-native"

import {
  type ReadaloudDecoratorStyle,
  defaultPreferences,
} from "@/database/preferencesTypes"
import { formatNumber } from "@/formatting"
import { cn } from "@/lib/utils"
import {
  useGetBookPreferencesQuery,
  useGetGlobalPreferencesQuery,
  useSetBookPreferencesAsDefaultsMutation,
  useUpdateBookPreferenceMutation,
  useUpdateGlobalPreferenceMutation,
} from "@/store/localApi"
import { type UUID } from "@/uuid"

import { LoadingView } from "./LoadingView"
import { ButtonGroup, ButtonGroupButton } from "./ui/ButtonGroup"
import { Button } from "./ui/button"
import { Select, SelectItem, SelectTrigger, SelectValue } from "./ui/select"
import { Slider } from "./ui/slider"
import { Switch } from "./ui/switch"
import { Text } from "./ui/text"
import { colors } from "./ui/tokens/colors"
import { fontSizes } from "./ui/tokens/fontSizes"
import { spacing } from "./ui/tokens/spacing"

type Props = {
  bookUuid?: UUID
}

function getFontPreviewFamily(fontFamily: string) {
  switch (fontFamily) {
    case "Literata":
      return "Literata_500Medium"
    case "OpenDyslexic":
      return "OpenDyslexic-Regular"
    default:
      return fontFamily
  }
}

export function ReadingSettings({ bookUuid }: Props) {
  const router = useRouter()

  const { data: globalPreferences } = useGetGlobalPreferencesQuery()

  const { data: bookPreferences } = useGetBookPreferencesQuery(
    bookUuid ? { uuid: bookUuid } : skipToken,
  )

  const [updateGlobalPreference] = useUpdateGlobalPreferenceMutation()
  const [updateBookPreference] = useUpdateBookPreferenceMutation()
  const [setBookPreferencesAsDefaults] =
    useSetBookPreferencesAsDefaultsMutation()

  const preferences = useMemo(
    () =>
      bookPreferences
        ? globalPreferences && deepmerge(globalPreferences, bookPreferences)
        : globalPreferences,
    [globalPreferences, bookPreferences],
  )

  const dirty = useMemo(
    () => dequal(globalPreferences, preferences),
    [globalPreferences, preferences],
  )

  const typographyPreferencesAreDefaults = useMemo(
    () => dequal(preferences?.typography, defaultPreferences.typography),
    [preferences?.typography],
  )

  const updateTypography = (
    changes: Partial<(typeof defaultPreferences)["typography"]>,
  ) => {
    if (!preferences) return
    const value = { ...preferences.typography, ...changes }
    if (bookUuid) {
      updateBookPreference({ bookUuid, name: "typography", value })
    } else {
      updateGlobalPreference({ name: "typography", value })
    }
  }

  if (!preferences) return <LoadingView />

  const readaloudDecoratorStyle =
    preferences.readaloudDecoratorStyle ??
    defaultPreferences.readaloudDecoratorStyle

  const paragraphSpacing =
    preferences.typography.paragraphSpacing ??
    defaultPreferences.typography.paragraphSpacing

  return (
    <View>
      <Text variant="h2" className="border-b-0 pb-0">
        Appearance
      </Text>
      <View className="my-3 w-full gap-2">
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          className="shrink text-lg"
        >
          Theme
        </Text>
        <View className="w-full flex-row items-center justify-start">
          <ButtonGroup
            value={preferences.darkMode}
            onChange={(value: boolean | "auto" | "custom") => {
              updateGlobalPreference({ name: "darkMode", value })
            }}
          >
            {/* Four buttons on a narrow screen (and bolder glyphs, if the
                reader has iOS's Bold Text on) do not fit at the default
                padding: without this the last one is clipped by the edge. */}
            <ButtonGroupButton
              accessibilityLabel="Use light mode"
              className="shrink px-3"
              value={false}
            >
              <Text maxFontSizeMultiplier={1}>Light</Text>
            </ButtonGroupButton>
            <ButtonGroupButton
              accessibilityLabel="Use device dark mode setting"
              className="shrink px-3"
              value="auto"
            >
              <Text maxFontSizeMultiplier={1}>Device</Text>
            </ButtonGroupButton>
            <ButtonGroupButton
              accessibilityLabel="Use dark mode"
              className="shrink px-3"
              value={true}
            >
              <Text maxFontSizeMultiplier={1}>Dark</Text>
            </ButtonGroupButton>
            <ButtonGroupButton
              accessibilityLabel="Use a custom theme"
              className="shrink px-3"
              value="custom"
            >
              <Text maxFontSizeMultiplier={1}>Custom</Text>
            </ButtonGroupButton>
          </ButtonGroup>
        </View>
      </View>
      {/* Light and Dark are fixed palettes, so there is nothing to pick for
          them. Only Custom asks a question, and only once a theme exists. */}
      {preferences.darkMode === "custom" &&
        (preferences.colorThemes.length === 0 ? (
          <Link href="/custom-theme/new" asChild>
            <Button
              accessibilityLabel="Create a theme"
              size="flex"
              variant="ghost"
            >
              <Text
                numberOfLines={1}
                className="text-primary group-active:text-primary/80 shrink"
              >
                Create a theme
              </Text>
            </Button>
          </Link>
        ) : (
          <View className="my-3 w-full flex-row items-center justify-between">
            <Text
              maxFontSizeMultiplier={1}
              numberOfLines={1}
              className="shrink pr-3 text-lg"
            >
              Custom theme
            </Text>
            <Select
              value={{
                value: preferences.customTheme,
                label: preferences.customTheme,
              }}
              onValueChange={(option) => {
                if (!option) return
                updateGlobalPreference({
                  name: "customTheme",
                  value: option.value,
                })
              }}
            >
              <SelectTrigger
                accessibilityLabel={`Custom theme, ${preferences.customTheme}`}
              >
                <SelectValue placeholder="" />
              </SelectTrigger>
              {preferences.colorThemes.map(({ name }) => (
                <SelectItem key={name} label={name} value={name} />
              ))}
            </Select>
          </View>
        ))}
      <Link href="/custom-theme" asChild>
        <Button
          accessibilityLabel="Manage custom themes"
          size="flex"
          variant="ghost"
        >
          <Text
            numberOfLines={1}
            className="text-primary group-active:text-primary/80 shrink"
          >
            Manage custom themes
          </Text>
        </Button>
      </Link>
      <View className="my-3 w-full gap-3">
        <View className="w-full flex-row flex-wrap items-center justify-between gap-3">
          <Text
            maxFontSizeMultiplier={1.5}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Readaloud decoration
          </Text>
          <ButtonGroup
            value={readaloudDecoratorStyle}
            onChange={(value: ReadaloudDecoratorStyle) => {
              if (bookUuid) {
                updateBookPreference({
                  bookUuid,
                  name: "readaloudDecoratorStyle",
                  value,
                })
              } else {
                updateGlobalPreference({
                  name: "readaloudDecoratorStyle",
                  value,
                })
              }
            }}
          >
            <ButtonGroupButton
              accessibilityLabel="Use highlight readaloud decoration"
              size="sm"
              value="highlight"
            >
              <Text maxFontSizeMultiplier={1.5}>Highlight</Text>
            </ButtonGroupButton>
            <ButtonGroupButton
              accessibilityLabel="Use underline readaloud decoration"
              size="sm"
              value="underline"
            >
              <Text maxFontSizeMultiplier={1.5}>Underline</Text>
            </ButtonGroupButton>
          </ButtonGroup>
        </View>
        {readaloudDecoratorStyle === "highlight" && (
          <View className="w-full flex-row items-center justify-between gap-4">
            <Text
              maxFontSizeMultiplier={1.5}
              numberOfLines={1}
              className="shrink pr-3 text-lg"
            >
              Highlight color
            </Text>
            <Button
              accessibilityLabel="Change highlight color"
              className="h-8 w-8 rounded-full border border-white"
              variant="ghost"
              style={{ backgroundColor: preferences.readaloudColor }}
              size="icon"
              onPress={() => {
                router.push(
                  bookUuid
                    ? `/readaloud-color?uuid=${bookUuid}`
                    : "/readaloud-color",
                )
              }}
            />
          </View>
        )}
      </View>
      <Text variant="h2" className="mt-4 border-b-0 pb-0">
        Margins{!bookUuid && " defaults"}
      </Text>
      <View className="my-3 w-full gap-2">
        <View className="w-full flex-row items-center justify-between gap-4">
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Left margin
          </Text>
          <Text maxFontSizeMultiplier={1} className="shrink-0 text-sm">
            {preferences.layout.marginLeft ?? 0}px
          </Text>
        </View>
        <Slider
          accessibilityLabel="Left margin"
          className="w-full"
          start={0}
          stop={50}
          step={1}
          value={preferences.layout.marginLeft ?? 0}
          onValueChange={(value) => {
            const update = {
              ...preferences.layout,
              marginLeft: Math.round(value),
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "layout",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "layout", value: update })
            }
          }}
        />
      </View>
      <View className="my-3 w-full gap-2">
        <View className="w-full flex-row items-center justify-between gap-4">
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Right margin
          </Text>
          <Text maxFontSizeMultiplier={1} className="shrink-0 text-sm">
            {preferences.layout.marginRight ?? 0}px
          </Text>
        </View>
        <Slider
          accessibilityLabel="Right margin"
          className="w-full"
          start={0}
          stop={50}
          step={1}
          value={preferences.layout.marginRight ?? 0}
          onValueChange={(value) => {
            const update = {
              ...preferences.layout,
              marginRight: Math.round(value),
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "layout",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "layout", value: update })
            }
          }}
        />
      </View>

      <View>
        <Text variant="h2" className="border-b-0 pb-0">
          Typography{!bookUuid && " defaults"}
        </Text>
        {bookUuid ? (
          <View style={styles.typographyControls}>
            <Button
              accessibilityLabel="Set typography as defaults"
              disabled={dirty}
              variant="ghost"
              size="sm"
              onPress={() => {
                setBookPreferencesAsDefaults({ bookUuid })
              }}
            >
              <Text
                maxFontSizeMultiplier={1.5}
                numberOfLines={1}
                className={cn("shrink", dirty ? "opacity-50" : "text-primary")}
              >
                Set as defaults
              </Text>
            </Button>
            <Button
              accessibilityLabel="Reset typography to defaults"
              variant="ghost"
              size="sm"
              disabled={typographyPreferencesAreDefaults}
              onPress={() => {
                updateBookPreference({
                  bookUuid,
                  name: "typography",
                  value: {},
                })
              }}
            >
              <Text
                maxFontSizeMultiplier={1.5}
                numberOfLines={1}
                className={cn(
                  "shrink",
                  typographyPreferencesAreDefaults
                    ? "opacity-50"
                    : "text-primary",
                )}
              >
                Reset to defaults
              </Text>
            </Button>
          </View>
        ) : (
          <Pressable
            accessibilityLabel="Reset typography settings"
            accessibilityRole="button"
            accessibilityState={{ disabled: typographyPreferencesAreDefaults }}
            disabled={typographyPreferencesAreDefaults}
            onPress={() => {
              updateGlobalPreference({
                name: "typography",
                value: defaultPreferences.typography,
              })
            }}
          >
            <Text
              className={cn(
                "my-2 self-end",
                typographyPreferencesAreDefaults
                  ? "opacity-50"
                  : "text-primary",
              )}
            >
              Reset
            </Text>
          </Pressable>
        )}
      </View>

      <View className="my-3 w-full gap-2">
        <View className="w-full flex-row items-center justify-between gap-4">
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Font scaling
          </Text>
          <Text className="shrink-0 text-sm" maxFontSizeMultiplier={1}>
            {formatNumber(preferences.typography.scale, 2)}x
          </Text>
        </View>
        <Slider
          accessibilityLabel="Font scaling"
          className="w-full"
          start={0.7}
          stop={2}
          step={0.05}
          value={preferences.typography.scale}
          onValueChange={(value) => {
            const update = {
              ...preferences.typography,
              // Rounding to hundredths to account for floating point errors
              scale: Math.round(value * 100) / 100,
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "typography",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "typography", value: update })
            }
          }}
        />
      </View>
      <View className="my-3 w-full gap-2">
        <View className="w-full flex-row items-center justify-between gap-4">
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Line height
          </Text>
          <Text maxFontSizeMultiplier={1} className="shrink-0 text-sm">
            {formatNumber(preferences.typography.lineHeight, 2)}x
          </Text>
        </View>
        <Slider
          accessibilityLabel="Line height"
          className="w-full"
          start={1.0}
          stop={2.0}
          step={0.05}
          value={preferences.typography.lineHeight}
          onValueChange={(value) => {
            const update = {
              ...preferences.typography,
              // Rounding to hundredths to account for floating point errors
              lineHeight: Math.round(value * 100) / 100,
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "typography",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "typography", value: update })
            }
          }}
        />
      </View>
      <View className="my-3 w-full gap-2">
        <View className="w-full flex-row items-center justify-between gap-4">
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            className="shrink pr-3 text-lg"
          >
            Paragraph spacing
          </Text>
          <Text maxFontSizeMultiplier={1} className="shrink-0 text-sm">
            {formatNumber(paragraphSpacing, 2)}rem
          </Text>
        </View>
        <Slider
          accessibilityLabel="Paragraph spacing"
          className="w-full"
          start={0}
          stop={2.0}
          step={0.05}
          value={paragraphSpacing}
          onValueChange={(value) => {
            const update = {
              ...preferences.typography,
              // Rounding to hundredths to account for floating point errors
              paragraphSpacing: Math.round(value * 100) / 100,
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "typography",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "typography", value: update })
            }
          }}
        />
      </View>
      <View style={styles.field}>
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          className="shrink pr-3 text-lg"
        >
          Justified
        </Text>
        <Switch
          accessibilityLabel="Justify text"
          checked={preferences.typography.alignment === "justify"}
          onCheckedChange={(checked) => {
            updateTypography({ alignment: checked ? "justify" : "left" })
          }}
        />
      </View>
      <View style={styles.field}>
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          className="shrink pr-3 text-lg"
        >
          Hyphenation
        </Text>
        <Switch
          accessibilityLabel="Hyphenate words at the end of a line"
          checked={
            preferences.typography.hyphenation ??
            defaultPreferences.typography.hyphenation
          }
          onCheckedChange={(checked) => {
            updateTypography({ hyphenation: checked })
          }}
        />
      </View>
      <View style={styles.field}>
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          className="shrink pr-3 text-lg"
        >
          Paragraph indent
        </Text>
        <Switch
          accessibilityLabel="Indent the first line of each paragraph"
          checked={
            preferences.typography.paragraphIndent ??
            defaultPreferences.typography.paragraphIndent
          }
          onCheckedChange={(checked) => {
            updateTypography({ paragraphIndent: checked })
          }}
        />
      </View>
      <View style={styles.field}>
        <Text
          maxFontSizeMultiplier={1.25}
          numberOfLines={1}
          className="shrink pr-3 text-lg"
        >
          Font family
        </Text>
        <Select
          value={{
            value: preferences.typography.fontFamily,
            label: preferences.typography.fontFamily,
          }}
          onValueChange={(option) => {
            if (!option) return
            const update = {
              ...preferences.typography,
              fontFamily: option.value,
            }
            if (bookUuid) {
              updateBookPreference({
                bookUuid,
                name: "typography",
                value: update,
              })
            } else {
              updateGlobalPreference({ name: "typography", value: update })
            }
          }}
        >
          <SelectTrigger
            accessibilityLabel={`Font family, ${preferences.typography.fontFamily}`}
          >
            <SelectValue
              placeholder=""
              style={{
                fontFamily: getFontPreviewFamily(
                  preferences.typography.fontFamily,
                ),
              }}
            />
          </SelectTrigger>
          <SelectItem label="Literata" value="Literata" />
          <SelectItem label="OpenDyslexic" value="OpenDyslexic" />
          {preferences.customFonts.map(({ name }) => (
            <SelectItem key={name} label={name} value={name} />
          ))}
        </Select>
      </View>
      <Link href="custom-fonts" asChild>
        <Button
          accessibilityLabel="Manage custom fonts"
          size="flex"
          variant="ghost"
        >
          <Text
            numberOfLines={1}
            className="text-primary group-active:text-primary/80 shrink"
          >
            Manage custom fonts
          </Text>
        </Button>
      </Link>
    </View>
  )
}

const styles = StyleSheet.create({
  subsubheading: {
    ...fontSizes.xl,
    fontWeight: "600",
    marginVertical: spacing["1.5"],
  },
  subheading: {
    ...fontSizes["2xl"],
    fontWeight: "bold",
    marginVertical: spacing["1.5"],
  },
  explanation: {
    ...fontSizes.xs,
  },
  field: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: spacing["1.5"],
  },
  label: {
    ...fontSizes.lg,
    flexGrow: 0,
  },
  typographyHeaderContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
  bookTypographyHeaderContainer: {},
  typographyControls: { flexDirection: "row", justifyContent: "space-between" },
  pressable: {
    color: colors.primary9,
  },
  disabled: {
    opacity: 0.6,
  },
})
