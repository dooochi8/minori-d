import "server-only";
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { canvasSlide, deck, template } from "@/lib/db/schema";
import { newDeckId } from "@/lib/deck/store";
import { parseTheme } from "./read";
import { MAX_CANVAS_SLIDES, newId, slideSchema, slideTitle, themeSchema, type SlideDoc, type Theme } from "./schema";
import { BUILTIN_THEMES } from "./themes";

/**
 * 画面で作る資料と、型の読み書き。どの関数も持ち主 ID（ログインしたユーザーの id）を受け取り、
 * 持ち主のものにしか触らない。
 */

export type CanvasDeck = { id: string; title: string; rev: number; theme: Theme; slides: SlideDoc[] };

export async function createCanvasDeck(ownerId: string, title: string, theme: Theme, slides: SlideDoc[]): Promise<string> {
  const now = new Date();
  for (let attempt = 0; ; attempt++) {
    const id = newDeckId(now);
    try {
      await db.batch([
        db.insert(deck).values({
          id, ownerId, title, kind: "canvas", theme: JSON.stringify(theme),
          slideCount: slides.length, createdAt: now, updatedAt: now,
        }),
        db.insert(canvasSlide).values(
          slides.map((s, i) => ({ deckId: id, id: s.id, position: i + 1, title: slideTitle(s, i + 1), doc: JSON.stringify(s) })),
        ),
      ]);
      return id;
    } catch (e) {
      // 資料の ID がぶつかったときだけやり直す
      const [taken] = await db.select({ id: deck.id }).from(deck).where(eq(deck.id, id)).limit(1);
      if (!taken || attempt >= 4) throw e;
    }
  }
}

export async function getCanvasDeck(ownerId: string, id: string): Promise<CanvasDeck | null> {
  const [d] = await db
    .select({ id: deck.id, title: deck.title, rev: deck.rev, theme: deck.theme })
    .from(deck)
    .where(and(eq(deck.id, id), eq(deck.ownerId, ownerId), eq(deck.kind, "canvas"), isNull(deck.archivedAt)))
    .limit(1);
  if (!d) return null;
  const rows = await db
    .select({ doc: canvasSlide.doc })
    .from(canvasSlide)
    .where(eq(canvasSlide.deckId, id))
    .orderBy(asc(canvasSlide.position));
  return { id: d.id, title: d.title, rev: d.rev, theme: parseTheme(d.theme), slides: rows.map((r) => slideSchema.parse(JSON.parse(r.doc))) };
}

export type SavePatch = {
  rev: number;
  title?: string;
  theme?: Theme;
  /** 変わったスライドだけ */
  slides: SlideDoc[];
  /** スライドの並び（全部の id）。ないスライドは消す。何回かに分けて送るときは、最後の 1 回だけに付ける */
  order?: string[];
};
export type SaveResult =
  | { ok: true; rev: number }
  | { ok: false; reason: "conflict" | "not-found" | "bad-order" | "too-many" };

class Abort extends Error {
  constructor(readonly reason: "conflict" | "not-found" | "bad-order" | "too-many") {
    super(reason);
  }
}

/** 1 つのトランザクションで保存する。手元の版が古ければ、何も書かずに conflict を返す */
export async function saveCanvasDeck(ownerId: string, id: string, patch: SavePatch): Promise<SaveResult> {
  try {
    const rev = await db.transaction(async (tx) => {
      const [bumped] = await tx
        .update(deck)
        .set({
          rev: sql`${deck.rev} + 1`,
          updatedAt: new Date(),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.theme ? { theme: JSON.stringify(patch.theme) } : {}),
        })
        .where(
          and(eq(deck.id, id), eq(deck.ownerId, ownerId), eq(deck.kind, "canvas"), isNull(deck.archivedAt), eq(deck.rev, patch.rev)),
        )
        .returning({ rev: deck.rev });
      if (!bumped) {
        const [exists] = await tx
          .select({ id: deck.id })
          .from(deck)
          .where(and(eq(deck.id, id), eq(deck.ownerId, ownerId), eq(deck.kind, "canvas"), isNull(deck.archivedAt)))
          .limit(1);
        throw new Abort(exists ? "conflict" : "not-found");
      }

      for (const s of patch.slides) {
        const values = { title: slideTitle(s, 0), doc: JSON.stringify(s) };
        await tx
          .insert(canvasSlide)
          // 並びがまだ届いていないスライドは、いったん最後に置く
          .values({ deckId: id, id: s.id, position: 100_000, ...values })
          .onConflictDoUpdate({ target: [canvasSlide.deckId, canvasSlide.id], set: values });
      }
      if (patch.order) {
        const order = patch.order;
        await tx.delete(canvasSlide).where(and(eq(canvasSlide.deckId, id), notInArray(canvasSlide.id, order)));
        const kept = await tx.select({ id: canvasSlide.id }).from(canvasSlide).where(eq(canvasSlide.deckId, id));
        if (kept.length !== order.length || new Set(order).size !== order.length) throw new Abort("bad-order");
        const position = sql.join(
          order.map((sid, i) => sql`when ${sid} then ${sql.raw(String(i + 1))}`),
          sql` `,
        );
        await tx
          .update(canvasSlide)
          .set({ position: sql`case ${canvasSlide.id} ${position} end` })
          .where(and(eq(canvasSlide.deckId, id), inArray(canvasSlide.id, order)));
      }
      const [{ n }] = await tx.select({ n: sql<number>`count(*)` }).from(canvasSlide).where(eq(canvasSlide.deckId, id));
      if (n > MAX_CANVAS_SLIDES) throw new Abort("too-many");
      await tx.update(deck).set({ slideCount: n }).where(eq(deck.id, id));
      return bumped.rev;
    });
    return { ok: true, rev };
  } catch (e) {
    if (e instanceof Abort) return { ok: false, reason: e.reason };
    throw e;
  }
}

export type TemplateSummary = { id: string; name: string; builtin: boolean; theme: Theme };

/** 自分の型（新しい順）と、はじめから入っている型 */
export async function listTemplates(ownerId: string): Promise<TemplateSummary[]> {
  const rows = await db
    .select({ id: template.id, name: template.name, theme: template.theme })
    .from(template)
    .where(eq(template.ownerId, ownerId))
    .orderBy(desc(template.updatedAt));
  return [
    ...rows.map((r) => ({ id: r.id, name: r.name, builtin: false, theme: themeSchema.parse(JSON.parse(r.theme)) })),
    ...BUILTIN_THEMES.map((b) => ({ id: b.id, name: b.theme.name, builtin: true, theme: b.theme })),
  ];
}

export async function getTemplateTheme(ownerId: string, id: string): Promise<Theme | null> {
  const builtin = BUILTIN_THEMES.find((b) => b.id === id);
  if (builtin) return builtin.theme;
  const [row] = await db
    .select({ theme: template.theme })
    .from(template)
    .where(and(eq(template.id, id), eq(template.ownerId, ownerId)))
    .limit(1);
  return row ? themeSchema.parse(JSON.parse(row.theme)) : null;
}

export async function createTemplate(ownerId: string, theme: Theme): Promise<string> {
  const id = newId("t");
  const now = new Date();
  await db.insert(template).values({ id, ownerId, name: theme.name, theme: JSON.stringify(theme), createdAt: now, updatedAt: now });
  return id;
}

export async function updateTemplate(ownerId: string, id: string, theme: Theme): Promise<boolean> {
  const rows = await db
    .update(template)
    .set({ name: theme.name, theme: JSON.stringify(theme), updatedAt: new Date() })
    .where(and(eq(template.id, id), eq(template.ownerId, ownerId)))
    .returning({ id: template.id });
  return rows.length > 0;
}

/** 型を消す。その型で作った資料は、型の写しを持っているので変わらない */
export async function deleteTemplate(ownerId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(template)
    .where(and(eq(template.id, id), eq(template.ownerId, ownerId)))
    .returning({ id: template.id });
  return rows.length > 0;
}
