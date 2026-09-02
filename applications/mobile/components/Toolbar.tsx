import { skipToken } from "@reduxjs/toolkit/query"
import { Link } from "expo-router"
import { BookOpen, Headphones } from "lucide-react-native"
import { View } from "react-native"

import { useAppSelector } from "@/store/appState"
import { useGetBookQuery } from "@/store/localApi"
import {
  getCurrentlyPlayingBookUuid,
  getCurrentlyPlayingFormat,
} from "@/store/selectors/bookshelfSelectors"

import { NavigationItem } from "./toolbarItems/NavigationItem"
import { SearchItem } from "./toolbarItems/SearchItem"
import { SettingsItem } from "./toolbarItems/SettingsItem"
import { SleepTimerItem } from "./toolbarItems/SleepTimerItem"
import { SpeedItem } from "./toolbarItems/SpeedItem"
import { Button } from "./ui/button"
import { Icon } from "./ui/icon"

type Props = {
  mode: "audio" | "text"
}

export function Toolbar({ mode }: Props) {
  const bookUuid = useAppSelector(getCurrentlyPlayingBookUuid)
  const selectedFormat = useAppSelector(getCurrentlyPlayingFormat)
  const format = selectedFormat ?? "readaloud"

  const { data: book } = useGetBookQuery(
    bookUuid ? { uuid: bookUuid } : skipToken,
  )
  if (!book) return null

  return (
    <>
      <View className="flex-row items-center gap-1">
        {mode === "text" && <SearchItem />}
        {mode === "text" && <SettingsItem />}
        {/* The sleep timer stays an audio-screen control: in the reader it
            never fit the narrow layout, and the reader asked for it gone. */}
        {mode === "audio" && <SleepTimerItem />}
        <SpeedItem />
        <NavigationItem mode={mode} />
        {format === "readaloud" &&
          (mode === "audio" ? (
            <Link
              asChild
              replace
              href={{
                pathname: "/read/[uuid]",
                params: { uuid: book.uuid, format },
              }}
            >
              <Button
                accessibilityLabel={`Switch to reading ${book.title}`}
                variant="ghost"
                size="icon"
              >
                <Icon as={BookOpen} size={24} />
              </Button>
            </Link>
          ) : (
            <Link
              asChild
              replace
              href={{
                pathname: "/listen/[uuid]",
                params: { uuid: book.uuid, format },
              }}
            >
              <Button
                accessibilityLabel={`Switch to listening to ${book.title}`}
                variant="ghost"
                size="icon"
              >
                <Icon as={Headphones} size={24} />
              </Button>
            </Link>
          ))}
      </View>
    </>
  )
}
