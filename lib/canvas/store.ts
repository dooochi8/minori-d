import "server-only";
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { canvasSlide, deck, template } from "@/lib/db/schema";
import { newDeckId } from "@/lib/deck/store";
import { slideHeading } from "./frame";
import { parseTheme } from "./read";
import { MAX_CANVAS_SLIDES, newId, slideSchema, themeSchema, type SlideDoc, type Theme } from "./schema";
import { BUILTIN_THEMES } from "./themes";

/** 1 回に返すスライドの大きさ。1 枚の上限（2.5 MB）より大きく、Worker のメモリ（128 MB）に余裕を残す */
const PAGE_BYTES = 3 * 1024 * 1024;
const STATEMENT_CHARS = 1024 * 1024;

function groupBySize<T>(items: T[], sizeOf: (item: T) => number, limit: number): T[][] {
  const groups: T[][] = [];
  let size = 0;
  for (const item of items) {
    const current = groups.at(-1);
    size += sizeOf(item);
    if (current && size <= limit) {
      current.push(item);
    } else {
      groups.push([item]);
      size = sizeOf(item);
    }
  }
  return groups;
}

/**
 * 画面で作る資料と、型の読み書き。どの関数も持ち主 ID（ログインしたユーザーの id）を受け取り、
 * 持ち主のものにしか触らない。
 */

/** 資料の名前・型・版。スライドは大きいことがあるので、別に読む */
export type CanvasHead = { id: string; title: string; rev: number; saveId: string | null; theme: Theme };
export type CanvasDeck = CanvasHead & { slides: SlideDoc[] };
/** スライドの続き。rev は、読んだときの版。next があれば、そこから先が残っている */
export type CanvasPage = { rev: number; slides: SlideDoc[]; next: number | null };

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
          slides.map((s, i) => ({ deckId: id, id: s.id, position: i + 1, title: slideHeading(s), doc: JSON.stringify(s) })),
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

const editable = (ownerId: string, id: string) =>
  and(eq(deck.id, id), eq(deck.ownerId, ownerId), eq(deck.kind, "canvas"), isNull(deck.archivedAt));

export async function getCanvasHead(ownerId: string, id: string): Promise<CanvasHead | null> {
  const [d] = await db
    .select({ id: deck.id, title: deck.title, rev: deck.rev, saveId: deck.saveId, theme: deck.theme })
    .from(deck)
    .where(editable(ownerId, id))
    .limit(1);
  return d ? { ...d, theme: parseTheme(d.theme) } : null;
}

/** 前から from 枚を飛ばして、応答に収まる分だけスライドを返す。1 枚は必ず返す */
export async function getCanvasPage(ownerId: string, id: string, from: number, maxBytes = PAGE_BYTES): Promise<CanvasPage | null> {
  const sizes = await db
    .select({ id: canvasSlide.id, bytes: sql<number>`length(cast(${canvasSlide.doc} as blob))` })
    .from(canvasSlide)
    .innerJoin(deck, eq(deck.id, canvasSlide.deckId))
    .where(editable(ownerId, id))
    .orderBy(asc(canvasSlide.position), asc(canvasSlide.id));
  let to = from;
  for (let sum = 0; to < sizes.length; to++) {
    sum += sizes[to].bytes;
    if (to > from && sum > maxBytes) break;
  }
  const ids = sizes.slice(from, to).map((s) => s.id);
  // 版と中身は、同じ時点のものを読む（読んでいる間に保存されたら、受け取った側が版の違いで気づく）
  const [heads, rows] = await db.batch([
    db.select({ rev: deck.rev }).from(deck).where(editable(ownerId, id)).limit(1),
    db.select({ id: canvasSlide.id, doc: canvasSlide.doc }).from(canvasSlide).where(and(eq(canvasSlide.deckId, id), inArray(canvasSlide.id, ids))),
  ]);
  if (!heads[0]) return null;
  const docs = new Map(rows.map((r) => [r.id, r.doc]));
  return {
    rev: heads[0].rev,
    slides: ids.flatMap((sid) => {
      const doc = docs.get(sid);
      return doc === undefined ? [] : [slideSchema.parse(JSON.parse(doc))];
    }),
    next: to < sizes.length ? to : null,
  };
}

export async function getCanvasSlides(ownerId: string, id: string, indexes: number[]): Promise<{ index: number; doc: SlideDoc }[]> {
  const rows = await db
    .select({ index: canvasSlide.position, doc: canvasSlide.doc })
    .from(canvasSlide)
    .innerJoin(deck, eq(deck.id, canvasSlide.deckId))
    .where(and(editable(ownerId, id), inArray(canvasSlide.position, indexes)))
    .orderBy(asc(canvasSlide.position));
  return rows.map(({ index, doc }) => ({ index, doc: slideSchema.parse(JSON.parse(doc)) }));
}

export type SavePatch = {
  rev: number;
  /** 保存ごとの id。返事が届かなかった画面が、自分の保存が届いていたかを確かめるのに使う */
  saveId?: string;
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
          saveId: patch.saveId ?? null,
          updatedAt: new Date(),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.theme ? { theme: JSON.stringify(patch.theme) } : {}),
        })
        .where(
          and(editable(ownerId, id), eq(deck.rev, patch.rev)),
        )
        .returning({ rev: deck.rev });
      if (!bumped) {
        const [exists] = await tx
          .select({ rev: deck.rev, saveId: deck.saveId })
          .from(deck)
          .where(editable(ownerId, id))
          .limit(1);
        // 同じ保存が 2 回届いた（通信の途中で送り直された）ときは、1 回目の結果を返す
        if (exists && patch.saveId && exists.saveId === patch.saveId) return exists.rev;
        throw new Abort(exists ? "conflict" : "not-found");
      }

      const rows = patch.slides.map((s) => ({
        deckId: id,
        id: s.id,
        // 並びがまだ届いていないスライドは、いったん最後に置く
        position: 100_000,
        title: slideHeading(s),
        doc: JSON.stringify(s),
      }));
      for (const values of groupBySize(rows, (row) => row.doc.length, STATEMENT_CHARS)) {
        await tx
          .insert(canvasSlide)
          .values(values)
          .onConflictDoUpdate({
            target: [canvasSlide.deckId, canvasSlide.id],
            set: { title: sql`excluded.title`, doc: sql`excluded.doc` },
          });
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
      // 分けて送っている途中は、消すスライドがまだ残っている。並びが届いた最後の 1 回で、上限を守る
      if (n > (patch.order ? MAX_CANVAS_SLIDES : MAX_CANVAS_SLIDES * 2)) throw new Abort("too-many");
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

/** 自分の型の名前だけ（新しい順）。型は画像を含んで大きいので、1 つずつ getTemplateTheme で読む */
export async function listTemplateNames(ownerId: string): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: template.id, name: template.name })
    .from(template)
    .where(eq(template.ownerId, ownerId))
    .orderBy(desc(template.updatedAt));
}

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
