import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { listCanvasOutline, renderCanvasSlide } from "@/lib/canvas/read";
import { db } from "@/lib/db";
import { slide } from "@/lib/db/schema";
import type { Slide } from "./types";

/**
 * 資料の中身を、取り込んだ HTML か画面で作ったものかによらず、同じ形で読む。
 * ここでは持ち主を確かめない。呼ぶ側（store.ts・share.ts）が、持ち主か共有トークンを確かめてから使う。
 */
export type DeckKind = "html" | "canvas";

export async function readOutline(deckId: string, kind: DeckKind): Promise<{ index: number; title: string }[]> {
  if (kind === "canvas") return listCanvasOutline(deckId);
  return db
    .select({ index: slide.position, title: slide.title })
    .from(slide)
    .where(eq(slide.deckId, deckId))
    .orderBy(asc(slide.position));
}

export async function readSlide(deckId: string, kind: DeckKind, index: number): Promise<Slide | null> {
  if (kind === "canvas") return renderCanvasSlide(deckId, index);
  const [row] = await db
    .select({ index: slide.position, title: slide.title, html: slide.html, notes: slide.notes })
    .from(slide)
    .where(and(eq(slide.deckId, deckId), eq(slide.position, index)))
    .limit(1);
  return row ?? null;
}
