/**
 * アプリの表。資料の持ち主 ID（ownerId）は Better Auth の user.id を使う（要件定義 5 章）。
 * 共有リンクは Step 5 で足す。
 */
import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";
import { user } from "./schema-auth";

export const deck = sqliteTable(
  "deck",
  {
    /** YYYYMMDD-xxxx の形 */
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    memo: text("memo"),
    /** 公開範囲。Step 4 は private だけ（切り替えは Step 5） */
    visibility: text("visibility", { enum: ["private", "link"] }).notNull().default("private"),
    slideCount: integer("slide_count").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("deck_owner_idx").on(t.ownerId, t.archivedAt, t.updatedAt)],
);

/** スライド。元のファイルは持たず、検証済みの本文と台本がここで正本 */
export const slide = sqliteTable(
  "slide",
  {
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    /** 1 から数えた順番 */
    position: integer("position").notNull(),
    title: text("title").notNull(),
    html: text("html").notNull(),
    notes: text("notes"),
  },
  (t) => [primaryKey({ columns: [t.deckId, t.position] })],
);
