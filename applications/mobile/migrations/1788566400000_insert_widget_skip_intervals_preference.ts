import { type Kysely } from "kysely"

import { type DB } from "@/database/schema"
import { randomUUID } from "@/uuid"

export async function up(db: Kysely<DB>): Promise<void> {
  await db
    .insertInto("preferences")
    .values({
      uuid: randomUUID(),
      name: "widgetSkipIntervals",
      value: JSON.stringify({ rewind: 15, forward: 30 }),
    })
    .execute()
}

export async function down(db: Kysely<DB>): Promise<void> {
  await db
    .deleteFrom("preferences")
    .where("name", "=", "widgetSkipIntervals")
    .execute()
}
