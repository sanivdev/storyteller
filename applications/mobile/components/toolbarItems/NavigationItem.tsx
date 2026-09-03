import { router } from "expo-router"
import { TableOfContentsIcon } from "lucide-react-native"

import { getLastNavigationMenuTab } from "@/components/toolbarItems/navigation/navigationMenuSessionState"
import { GlassIconButton } from "@/components/ui/glass"
import { Icon } from "@/components/ui/icon"
import { useAppSelector } from "@/store/appState"
import {
  getCurrentlyPlayingBookUuid,
  getCurrentlyPlayingFormat,
} from "@/store/selectors/bookshelfSelectors"

interface Props {
  mode: "text" | "audio"
}

export function NavigationItem({ mode }: Props) {
  const bookUuid = useAppSelector(getCurrentlyPlayingBookUuid)
  const format = useAppSelector(getCurrentlyPlayingFormat) ?? "readaloud"

  return (
    <GlassIconButton
      accessibilityLabel="Open navigation menu"
      disabled={!bookUuid}
      onPress={() => {
        if (!bookUuid) return

        const tab = getLastNavigationMenuTab()

        router.push({
          pathname: `/navigation-menu/${tab}`,
          params: { uuid: bookUuid, format, mode },
        })
      }}
    >
      <Icon as={TableOfContentsIcon} size={24} />
    </GlassIconButton>
  )
}
