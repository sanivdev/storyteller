import { skipToken } from "@reduxjs/toolkit/query"
import { useGlobalSearchParams, useRouter } from "expo-router"

import { LoadingView } from "@/components/LoadingView"
import { ReadaloudColorPicker } from "@/components/ReadaloudColorPicker"
import {
  useGetBookPreferencesQuery,
  useGetGlobalPreferencesQuery,
  useUpdateBookPreferenceMutation,
  useUpdateGlobalPreferenceMutation,
} from "@/store/localApi"
import { type UUID } from "@/uuid"

type ReadaloudColorParams = {
  uuid?: UUID
}

export default function ReadaloudColorScreen() {
  const { uuid: bookUuid } = useGlobalSearchParams<ReadaloudColorParams>()
  const router = useRouter()

  const { data: globalPreferences } = useGetGlobalPreferencesQuery()
  const { data: bookPreferences } = useGetBookPreferencesQuery(
    bookUuid ? { uuid: bookUuid } : skipToken,
  )
  const [updateGlobalPreference] = useUpdateGlobalPreferenceMutation()
  const [updateBookPreference] = useUpdateBookPreferenceMutation()

  const initialValue =
    (bookUuid ? bookPreferences?.readaloudColor : undefined) ??
    globalPreferences?.readaloudColor

  if (!initialValue) return <LoadingView />

  return (
    <ReadaloudColorPicker
      initialValue={initialValue}
      onClose={() => {
        router.back()
      }}
      onSave={(value) => {
        if (bookUuid) {
          updateBookPreference({ bookUuid, name: "readaloudColor", value })
        } else {
          updateGlobalPreference({ name: "readaloudColor", value })
        }
        router.back()
      }}
    />
  )
}
