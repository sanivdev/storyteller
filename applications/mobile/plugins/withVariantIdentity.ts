import { copyFile, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { type ExpoConfig } from "expo/config"
import {
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} from "expo/config-plugins"

/**
 * The build setting the display name is read from, so that one Xcode project
 * can carry two names.
 */
const DISPLAY_NAME_SETTING = "APP_DISPLAY_NAME"

/**
 * The icon set the development build uses, so the two apps can be told apart on
 * the home screen. The release build keeps the Icon Composer icon named by
 * `ios.icon`, which this plugin never touches.
 */
const DEV_ICON_SET = "AppIcon"
const DEV_ICON_SOURCE = "assets/icon-dev.png"
const DEV_ICON_FILE = "icon-dev.png"

type Variant = {
  name: string
  bundleIdentifier: string
}

/**
 * Gives the Debug and Release configurations their own name and bundle
 * identifier, so the development build and the standalone build live side by
 * side on the device instead of overwriting each other.
 *
 * Expo itself picks one identity per prebuild, from `APP_VARIANT`. Setting the
 * two by hand in Xcode worked but could not survive: `ios/` is generated, and
 * it is git-ignored, so those edits existed on one machine only. A plugin is
 * the version of that fix which is written down and re-applied every time the
 * native project is rebuilt.
 */
export default function withVariantIdentity(
  config: ExpoConfig,
  variants: { debug: Variant; release: Variant },
) {
  const withIcon = withDangerousMod(config, [
    "ios",
    async (config) => {
      // `expo prebuild` leaves this icon set declared but empty, since the app
      // icon comes from the Icon Composer bundle. The development build fills
      // it in, and points at it through the build setting below.
      const iconSet = join(
        config.modRequest.platformProjectRoot,
        config.modRequest.projectName!,
        "Images.xcassets",
        `${DEV_ICON_SET}.appiconset`,
      )
      await mkdir(iconSet, { recursive: true })
      await copyFile(
        join(config.modRequest.projectRoot, DEV_ICON_SOURCE),
        join(iconSet, DEV_ICON_FILE),
      )
      await writeFile(
        join(iconSet, "Contents.json"),
        `${JSON.stringify(
          {
            images: [
              {
                filename: DEV_ICON_FILE,
                idiom: "universal",
                platform: "ios",
                size: "1024x1024",
              },
            ],
            info: { version: 1, author: "expo" },
          },
          null,
          2,
        )}\n`,
      )

      return config
    },
  ])

  const named = withInfoPlist(withIcon, (config) => {
    config.modResults["CFBundleDisplayName"] = `$(${DISPLAY_NAME_SETTING})`
    return config
  })

  return withXcodeProject(named, (config) => {
    const buildConfigurations =
      config.modResults.pbxXCBuildConfigurationSection()

    for (const key of Object.keys(buildConfigurations)) {
      const entry = buildConfigurations[key]
      // Comment entries (`<key>_comment`) are strings, and the project-level
      // configurations carry no bundle identifier - only the app target's do,
      // which is exactly what we want to rewrite.
      if (typeof entry !== "object") continue
      const buildSettings = entry.buildSettings
      if (!buildSettings?.["PRODUCT_BUNDLE_IDENTIFIER"]) continue

      const variant =
        entry.name === "Release" ? variants.release : variants.debug

      buildSettings[DISPLAY_NAME_SETTING] = `"${variant.name}"`
      if (entry.name !== "Release") {
        buildSettings["ASSETCATALOG_COMPILER_APPICON_NAME"] = DEV_ICON_SET
      }
      buildSettings["PRODUCT_BUNDLE_IDENTIFIER"] =
        `"${variant.bundleIdentifier}"`
    }

    return config
  })
}
