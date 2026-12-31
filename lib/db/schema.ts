/**
 * アプリの表。資料の持ち主 ID（ownerId）は Better Auth の user.id を使う（要件定義 5 章）。
 */
import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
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
    /** html＝取り込んだ HTML（slide の表）、canvas＝画面で作った資料（canvas_slide の表） */
    kind: text("kind", { enum: ["html", "canvas"] }).notNull().default("html"),
    /** 画面で作った資料の版。保存のたびに 1 増え、古い版からの上書きを止める */
    rev: integer("rev").notNull().default(0),
    /** 最後の保存の id。返事が届かなかった画面が、自分の保存だったかを確かめる */
    saveId: text("save_id"),
    /** 画面で作った資料の型（JSON の写し）。元の型を直したり消したりしても、資料は変わらない */
    theme: text("theme"),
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

/** 画面で作った資料のスライド。JSON（lib/canvas/schema.ts）が正本で、HTML は読むときに作る */
export const canvasSlide = sqliteTable(
  "canvas_slide",
  {
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    position: integer("position").notNull(),
    /** 目次の名前。doc から作る */
    title: text("title").notNull(),
    doc: text("doc").notNull(),
  },
  (t) => [primaryKey({ columns: [t.deckId, t.id] }), index("canvas_slide_order_idx").on(t.deckId, t.position)],
);

/** 会社の型（PowerPoint・PDF から作ったもの）。元のファイルは持たない */
export const template = sqliteTable(
  "template",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    theme: text("theme").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("template_owner_idx").on(t.ownerId, t.updatedAt)],
);

/**
 * 共有リンク（Step 5）。トークンそのものは持たず、SHA-256 のハッシュだけを持つ。
 * 資料ごとに、無効にしていないリンクは 1 本だけ（部分ユニーク索引で DB が守る）。
 */
export const shareLink = sqliteTable(
  "share_link",
  {
    id: text("id").primaryKey(),
    deckId: text("deck_id")
      .notNull()
      .references(() => deck.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (t) => [uniqueIndex("share_link_one_active").on(t.deckId).where(sql`${t.revokedAt} is null`)],
);
