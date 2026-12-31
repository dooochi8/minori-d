import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { canvasSlide, deck } from "@/lib/db/schema";
import { slideName } from "./frame";
import type { Slide } from "@/lib/deck/types";
import { renderSlide } from "./render";
import { slideSchema, themeSchema } from "./schema";
import { DEFAULT_THEME } from "./themes";

/**
 * 画面で作った資料を、ビューア・発表・共有のために読む。
 * ここでは持ち主を確かめない。呼ぶ側（lib/deck/content.ts を使う store.ts・share.ts）が、持ち主か共有トークンを確かめてから使う。
 */
export async function listCanvasOutline(deckId: string): Promise<{ index: number; title: string }[]> {
  const rows = await db
    .select({ title: canvasSlide.title })
    .from(canvasSlide)
    .where(eq(canvasSlide.deckId, deckId))
    .orderBy(asc(canvasSlide.position));
  return rows.map((r, i) => ({ index: i + 1, title: slideName(r.title, i + 1) }));
}

export function parseTheme(json: string | null) {
  return json ? themeSchema.parse(JSON.parse(json)) : DEFAULT_THEME;
}

export async function renderCanvasSlide(
  deckId: string,
  index: number,
): Promise<Slide | null> {
  const [row] = await db
    .select({ title: canvasSlide.title, doc: canvasSlide.doc, theme: deck.theme })
    .from(canvasSlide)
    .innerJoin(deck, eq(deck.id, canvasSlide.deckId))
    .where(eq(canvasSlide.deckId, deckId))
    .orderBy(asc(canvasSlide.position))
    .limit(1)
    .offset(index - 1);
  if (!row) return null;
  const doc = slideSchema.parse(JSON.parse(row.doc));
  return { index, title: slideName(row.title, index), html: renderSlide(doc, parseTheme(row.theme), index), notes: doc.notes || null };
}
