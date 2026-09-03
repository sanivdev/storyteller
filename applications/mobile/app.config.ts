import { type ConfigContext, type ExpoConfig } from "expo/config"
import "tsx/cjs"

import packageInfo from "./package.json"
import withVariantIdentity from "./plugins/withVariantIdentity"

/**
 * The two identities the one Xcode project carries: the development build that
 * talks to Metro, and the standalone build. They are applied per build
 * configuration by `withVariantIdentity`, so both can sit on the device at
 * once - `name` and `ios.bundleIdentifier` below only say which one this
 * prebuild is nominally for.
 */
const VARIANTS = {
  debug: {
    name: "Sanivteller (dev)",
    bundleIdentifier: "com.gabrielvinas.storyteller.dev",
  },
  release: {
    name: "Sanivteller",
    bundleIdentifier: "com.gabrielvinas.storyteller",
  },
}

const IS_DEV = process.env["APP_VARIANT"] === "development"

export default ({ config }: ConfigContext): ExpoConfig => {
  return withVariantIdentity(
    {
      ...config,
      owner: "storyteller-platform",
      name: IS_DEV ? "Sanivteller (dev)" : "Sanivteller",
      slug: "storyteller",
      version: packageInfo.version,
      icon: "./assets/Storyteller_Logo.png",
      userInterfaceStyle: "automatic",
      // Storyteller is a reading app; landscape brings nothing but reflow churn.
      orientation: "portrait",
      scheme: "storyteller",
      experiments: {
        reactCompiler: true,
      },
      plugins: [
        "expo-background-task",
        "expo-status-bar",
        [
          "expo-camera",
          {
            cameraPermission:
              "Allow Storyteller to use the camera to scan QR codes for device sign-in.",
          },
        ],
        "expo-image",
        "expo-sharing",
        "expo-web-browser",
        "expo-router",
        "expo-secure-store",
        [
          "expo-build-properties",
          {
            ios: {
              deploymentTarget: "16.4",
              extraPods: [
                { name: "Minizip", modular_headers: true },
                { name: "ZIPFoundation", version: "~> 0.9" },
                {
                  name: "ReadiumShared",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                },
                {
                  name: "ReadiumStreamer",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                },
                {
                  name: "ReadiumNavigator",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                },
                {
                  name: "ReadiumOPDS",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                },
                {
                  name: "ReadiumLCP",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                },
                {
                  name: "ReadiumAdapterGCDWebServer",
                  version: "~> 3.6.0",
                  source: "https://github.com/readium/podspecs",
                  modular_headers: true,
                },
                { name: "ReadiumGCDWebServer", modular_headers: true },
              ],
            },
          },
        ],
        [
          "expo-font",
          {
            fonts: [
              "./assets/fonts/YoungSerif.ttf",
              "./assets/fonts/OpenDyslexic-Regular.otf",
              "./assets/fonts/OpenDyslexic-Bold.otf",
              "./assets/fonts/OpenDyslexic-Bold-Italic.otf",
              "./assets/fonts/OpenDyslexic-Italic.otf",
              "./node_modules/@expo-google-fonts/literata/Literata_500Medium.ttf",
            ],
          },
        ],
        [
          "expo-document-picker",
          {
            iCloudContainerEnvironment: IS_DEV ? "Development" : "Production",
          },
        ],
        [
          "expo-splash-screen",
          {
            image: "./assets/Storyteller_Logo.png",
            resizeMode: "contain",
            imageWidth: 300,
            backgroundColor: "#ffffff",
            dark: {
              image: "./assets/Storyteller_Logo.png",
              imageWidth: 300,
              backgroundColor: "#000000",
              resizeMode: "contain",
            },
          },
        ],
        // NOTE: Sentry is _only_ enabled for debug builds used to track down
        // specific crash errors. It is _not_ included in the public Storyteller
        // releases (either in the app stores or on GitLab's release page).
        ...(process.env["ENABLE_SENTRY"]
          ? [
              [
                "@sentry/react-native/expo",
                {
                  url: "https://sentry.io/",
                  project: "storyteller-mobile",
                  organization: "storyteller-po",
                },
              ] as [string, unknown],
            ]
          : []),
      ],
      runtimeVersion: {
        policy: "appVersion",
      },
      assetBundlePatterns: ["**/*"],
      ios: {
        // iPhone only.
        supportsTablet: false,
        bundleIdentifier: IS_DEV
          ? "com.gabrielvinas.storyteller.dev"
          : "com.gabrielvinas.storyteller",
        config: {
          usesNonExemptEncryption: false,
        },
        icon: "./assets/storyteller-ios.icon",
        infoPlist: {
          UISupportsDocumentBrowser: true,
          UIFileSharingEnabled: true,
          LSSupportsOpeningDocumentsInPlace: true,
          UIBackgroundModes: ["audio", "processing"],
          NSCameraUsageDescription:
            "Allow Storyteller to use the camera to scan QR codes for device sign-in.",
          NSMicrophoneUsageDescription:
            "This permission is not needed by the app, but it is required by an underlying API. If you see this dialog, contact us.",
          CFBundleDocumentTypes: [
            {
              CFBundleTypeName: "EPUB",
              LSItemContentTypes: ["org.idpf.epub-container"],
              LSHandlerRank: "Owner",
            },
          ],
        },
      },
      extra: {
        eas: {
          projectId: "3cc95011-19af-4637-a666-e1bec160c0f8",
        },
      },
    },
    VARIANTS,
  )
}
