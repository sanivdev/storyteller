import Clipboard from "@react-native-clipboard/clipboard"
import { skipToken } from "@reduxjs/toolkit/query"
import { type RefObject } from "react"
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { type HighlightTint } from "@/colors"
import { type HighlightContext } from "@/database/schema"
import { useColorTheme } from "@/hooks/useColorTheme"
import { CopyIcon } from "@/icons/CopyIcon"
import { TrashIcon } from "@/icons/TrashIcon"
import {
  type EPUBViewRef,
  type HighlightGeometry,
  type HighlightSpan,
  type ReadiumLocator,
  type TextSelection,
} from "@/modules/readium/src/Readium.types"
import {
  useApplyHighlightPlanMutation,
  useGetHighlightQuery,
} from "@/store/localApi"
import { type UUID, randomUUID } from "@/uuid"

import { HighlightColorPicker } from "./HighlightColorPicker"
import { isEditingActiveHighlight, planHighlightEdit } from "./highlightPlan"

type Props = {
  bookUuid: UUID
  x: number
  y: number
  selection: TextSelection | null
  activeHighlight: HighlightSpan | null
  epubViewRef: RefObject<EPUBViewRef | null>
  onClose: () => void
}

export function SelectionMenu({
  bookUuid,
  x,
  y,
  selection,
  activeHighlight,
  epubViewRef,
  onClose,
}: Props) {
  const dimensions = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { background } = useColorTheme()
  const [applyHighlightPlan] = useApplyHighlightPlanMutation()
  const { data: existingHighlight } = useGetHighlightQuery(
    activeHighlight ? { uuid: activeHighlight.id } : skipToken,
  )

  const active =
    activeHighlight && existingHighlight
      ? {
          ...activeHighlight,
          color: existingHighlight.color as HighlightTint,
        }
      : null

  const numIcons = active ? 7 : 6
  const panelWidth = numIcons * (24 + 16)
  const leftOffset = Math.max(
    16, // Minimum left padding
    Math.min(x - panelWidth / 2, dimensions.width - panelWidth - 16), // Prevent overflow on the right side
  )

  async function apply(color: HighlightTint) {
    const view = epubViewRef.current
    if (!view) return

    try {
      await applyToReader(view, color)
    } catch {
      // The reader went away mid-edit - the book closed, the view rebuilt. The
      // menu goes with it; there is nothing left to apply the colour to.
      onClose()
    }
  }

  async function applyToReader(view: EPUBViewRef, color: HighlightTint) {
    // The selection is read back from the document rather than from the last
    // event: it is the reader's handles, wherever they were left, that say what
    // this tap means.
    const geometryJson = await view.getHighlightGeometry()
    const geometry = geometryJson
      ? (JSON.parse(geometryJson) as HighlightGeometry)
      : null

    const plan = planHighlightEdit({
      color,
      selection: geometry?.selection ?? selection,
      active,
      highlights: geometry?.highlights ?? [],
    })

    const creates: {
      highlightId: UUID
      color: HighlightTint
      locator: ReadiumLocator
      context: HighlightContext | null
    }[] = []
    for (const create of plan.creates) {
      const built = await view.buildHighlightLocator(create.start, create.end)
      if (!built) continue
      creates.push({
        highlightId: randomUUID(),
        color: create.color,
        locator: built.locator,
        context:
          built.contextBefore === undefined && built.contextAfter === undefined
            ? null
            : {
                before: built.contextBefore ?? "",
                after: built.contextAfter ?? "",
              },
      })
    }

    await applyHighlightPlan({
      bookUuid,
      deletes: plan.deletes,
      recolor: plan.recolor,
      creates,
    })

    void view.clearTextSelection().catch(() => {})
    onClose()
  }

  return (
    // No backdrop: it used to sit over the whole page and ate the first touch
    // on a selection handle, which closed the menu instead of dragging the
    // selection. Tapping the text drops the selection, and that closes the menu.
    <View
      style={[
        styles.menu,
        {
          backgroundColor: background,
          top: Math.max(y - 40, insets.top),
          left: leftOffset,
        },
      ]}
    >
      <HighlightColorPicker
        // Lit only while a tap still acts on this highlight; once the
        // selection reaches past it, a tap makes a new one instead.
        value={
          isEditingActiveHighlight(active, selection) && active
            ? active.color
            : undefined
        }
        onChange={(color) => {
          void apply(color)
        }}
      />
      <Pressable
        accessibilityLabel="Copy selected text"
        accessibilityRole="button"
        style={styles.copyButton}
        onPress={() => {
          Clipboard.setString(selection?.text ?? "")
          onClose()
        }}
      >
        <CopyIcon />
      </Pressable>
      {active && (
        <Pressable
          accessibilityLabel="Delete highlight"
          accessibilityRole="button"
          style={styles.trashButton}
          onPress={() => {
            void applyHighlightPlan({
              bookUuid,
              deletes: [active.id],
              recolor: null,
              creates: [],
            })
            void epubViewRef.current?.clearTextSelection().catch(() => {})
            onClose()
          }}
        >
          <TrashIcon />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  menu: {
    position: "absolute",
    zIndex: 1000,
    flexDirection: "row",
    borderRadius: 8,
    shadowRadius: 4,
    shadowOpacity: 0.3,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowColor: "black",
  },
  button: {
    width: 24,
    height: 24,
    borderRadius: 12,
    margin: 8,
    borderWidth: 1,
    borderColor: "#AAA",
  },
  copyButton: {
    width: 24,
    height: 24,
    margin: 8,
  },
  trashButton: {
    width: 24,
    height: 24,
    margin: 8,
  },
})
