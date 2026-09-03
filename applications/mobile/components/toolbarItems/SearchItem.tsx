import { router } from "expo-router"
import { Search } from "lucide-react-native"

import { GlassIconButton } from "@/components/ui/glass"
import { Icon } from "@/components/ui/icon"
import { useAppSelector } from "@/store/appState"
import { getCurrentlyPlayingBookUuid } from "@/store/selectors/bookshelfSelectors"

export function SearchItem() {
  const bookUuid = useAppSelector(getCurrentlyPlayingBookUuid)

  return (
    <GlassIconButton
      accessibilityLabel="Search this book"
      disabled={!bookUuid}
      onPress={() => {
        if (!bookUuid) return

        router.push({
          pathname: "/book-search",
          params: { uuid: bookUuid },
        })
      }}
    >
      <Icon as={Search} size={22} strokeWidth={2.5} />
    </GlassIconButton>
  )
}
