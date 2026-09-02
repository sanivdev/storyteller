import { type Generated, type Kysely } from "kysely"

import { colors } from "@/components/ui/tokens/colors"
import { type ColorTheme } from "@/database/preferencesTypes"
import { type UUID, randomUUID } from "@/uuid"

// A local schema, as the other preference migrations do: "lightTheme" and
// "darkTheme" are gone from the app's own Preferences type, and this migration
// still has to name them.
interface PreferencesTable {
  createdAt: Generated<string>
  id: number | null
  name: string
  updatedAt: Generated<string>
  uuid: UUID
  value: string
}

interface DB {
  preferences: PreferencesTable
}

/**
 * Light and Dark stop being palettes picked out of a list and become fixed
 * ones (see lib/colorTheme). What is left of `colorThemes` is the reader's own
 * work, chosen through the new "Custom" mode - so the shipped themes go, and
 * with them the two selectors that used to name one theme per mode.
 */
export async function up(db: Kysely<DB>): Promise<void> {
  await db.transaction().execute(async (tr) => {
    await tr
      .updateTable("preferences")
      .set({ value: JSON.stringify([]) })
      .where("name", "=", "colorThemes")
      .execute()

    await tr
      .insertInto("preferences")
      .values({
        uuid: randomUUID(),
        name: "customTheme",
        value: JSON.stringify(""),
      })
      .execute()

    await tr
      .deleteFrom("preferences")
      .where("name", "in", ["lightTheme", "darkTheme"])
      .execute()
  })
}

const shippedThemes: ColorTheme[] = [
  {
    name: "Day",
    foreground: colors.gray9,
    background: colors.white,
    isDark: false,
  },
  {
    name: "Sepia",
    foreground: colors.brown9,
    background: colors.yellow0,
    isDark: false,
  },
  {
    name: "Crisp White",
    foreground: colors.black,
    background: colors.white,
    isDark: false,
  },
  {
    name: "Night",
    foreground: colors.gray3,
    background: colors.gray9,
    isDark: true,
  },
]

export async function down(db: Kysely<DB>): Promise<void> {
  await db.transaction().execute(async (tr) => {
    // The reader's own themes, if any, survive the round trip; the shipped
    // ones come back alongside them.
    const row = await tr
      .selectFrom("preferences")
      .select("value")
      .where("name", "=", "colorThemes")
      .executeTakeFirst()

    const existing = row
      ? ((typeof row.value === "string"
          ? JSON.parse(row.value)
          : row.value) as ColorTheme[])
      : []

    const restored = [
      ...shippedThemes,
      ...existing.filter(
        (theme) => !shippedThemes.some((shipped) => shipped.name === theme.name),
      ),
    ]

    await tr
      .updateTable("preferences")
      .set({ value: JSON.stringify(restored) })
      .where("name", "=", "colorThemes")
      .execute()

    for (const [name, value] of [
      ["lightTheme", "Day"],
      ["darkTheme", "Night"],
    ] as const) {
      await tr
        .insertInto("preferences")
        .values({ uuid: randomUUID(), name, value: JSON.stringify(value) })
        .execute()
    }

    await tr
      .deleteFrom("preferences")
      .where("name", "=", "customTheme")
      .execute()
  })
}
