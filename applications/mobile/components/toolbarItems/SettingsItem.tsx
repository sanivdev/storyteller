import { router } from "expo-router"
import { CaseSensitive } from "lucide-react-native"

import { GlassIconButton } from "@/components/ui/glass"
import { Icon } from "@/components/ui/icon"
import { useAppSelector } from "@/store/appState"
import { getCurrentlyPlayingBookUuid } from "@/store/selectors/bookshelfSelectors"

export function SettingsItem() {
  const bookUuid = useAppSelector(getCurrentlyPlayingBookUuid)

  return (
    <GlassIconButton
      accessibilityLabel="Open reading settings"
      disabled={!bookUuid}
      onPress={() => {
        if (!bookUuid) return

        router.push({
          pathname: "/reading-settings",
          params: { uuid: bookUuid },
        })
      }}
    >
      <Icon as={CaseSensitive} className="mt-0.5 -mb-0.5" size={24} />
    </GlassIconButton>
  )
}
