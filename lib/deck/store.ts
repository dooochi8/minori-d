import "server-only";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { deck, shareLink, slide } from "@/lib/db/schema";
import { listCanvasOutline, renderCanvasSlide } from "@/lib/canvas/read";
import { SAMPLE_DECK_ID, loadSampleDeck } from "./sample";
import type { ValidSlide } from "./validate";

/**
 * 資料の読み書き。どの関数も持ち主 ID（ログインしたユーザーの id）を受け取り、
 * 持ち主の資料にしか触らない。持ち主 ID はブラウザから受け取らない。
 */

export type DeckSummary = {
  id: string;
  title: string;
  kind: "html" | "canvas";
  slideCount: number;
  updatedAt: Date;
  archivedAt: Date | null;
};
export type DeckOutline = DeckSummary & { slides: { index: number; title: string }[] };
export type SlideContent = { index: number; title: string; html: string; notes: string | null };

export function newDeckId(now = new Date()): string {
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${ymd}-${[...bytes].map((b) => alphabet[b % alphabet.length]).join("")}`;
}

/** 検証済みのスライドで資料を作る。資料とスライドは 1 つのトランザクション（batch）で保存する */
export async function createDeck(ownerId: string, title: string, slides: ValidSlide[]): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newDeckId();
    const now = new Date();
    try {
      await db.batch([
        db.insert(deck).values({
          id,
          ownerId,
          title,
          slideCount: slides.length,
          createdAt: now,
          updatedAt: now,
        }),
        db.insert(slide).values(
          slides.map((s) => ({ deckId: id, position: s.index, title: s.title, html: s.html, notes: s.notes })),
        ),
      ]);
      return id;
    } catch (e) {
      // ID がぶつかったときだけやり直す（batch 全体が取り消されるので途中のデータは残らない）
      if (String(e).includes("UNIQUE") || String(e).includes("PRIMARY KEY")) continue;
      throw e;
    }
  }
  throw new Error("資料の ID を決められなかった");
}

export async function listDecks(ownerId: string, archived: boolean): Promise<DeckSummary[]> {
  return db
    .select({
      id: deck.id,
      title: deck.title,
      kind: deck.kind,
      slideCount: deck.slideCount,
      updatedAt: deck.updatedAt,
      archivedAt: deck.archivedAt,
    })
    .from(deck)
    .where(and(eq(deck.ownerId, ownerId), archived ? isNotNull(deck.archivedAt) : isNull(deck.archivedAt)))
    .orderBy(desc(deck.updatedAt));
}

export async function getDeckOutline(ownerId: string, id: string): Promise<DeckOutline | null> {
  if (id === SAMPLE_DECK_ID) {
    const s = await loadSampleDeck();
    return {
      id: s.id,
      title: s.title,
      kind: "html",
      slideCount: s.slides.length,
      updatedAt: new Date(0),
      archivedAt: null,
      slides: s.slides.map(({ index, title }) => ({ index, title })),
    };
  }
  const [d] = await db
    .select({
      id: deck.id,
      title: deck.title,
      kind: deck.kind,
      slideCount: deck.slideCount,
      updatedAt: deck.updatedAt,
      archivedAt: deck.archivedAt,
    })
    .from(deck)
    .where(and(eq(deck.id, id), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d) return null;
  const rows =
    d.kind === "canvas"
      ? await listCanvasOutline(id)
      : await db
          .select({ index: slide.position, title: slide.title })
          .from(slide)
          .where(eq(slide.deckId, id))
          .orderBy(asc(slide.position));
  return {
    id: d.id,
    title: d.title,
    kind: d.kind,
    slideCount: d.slideCount,
    updatedAt: d.updatedAt,
    archivedAt: d.archivedAt,
    slides: rows,
  };
}

/** 1 枚だけ返す（全ページの本文を一度に返さない） */
export async function getSlide(ownerId: string, id: string, index: number): Promise<SlideContent | null> {
  if (id === SAMPLE_DECK_ID) {
    const s = (await loadSampleDeck()).slides[index - 1];
    return s ? { index: s.index, title: s.title, html: s.html, notes: s.notes } : null;
  }
  const [d] = await db
    .select({ kind: deck.kind })
    .from(deck)
    .where(and(eq(deck.id, id), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d) return null;
  if (d.kind === "canvas") return renderCanvasSlide(id, index);
  const [row] = await db
    .select({ index: slide.position, title: slide.title, html: slide.html, notes: slide.notes })
    .from(slide)
    .innerJoin(deck, eq(deck.id, slide.deckId))
    .where(and(eq(slide.deckId, id), eq(slide.position, index), eq(deck.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

/**
 * アーカイブする・戻す。アーカイブすると共有リンクは無効になり、公開範囲は「自分だけ」に戻る。
 * 戻しても古いリンクは生き返らない（要件定義 Step 5）。
 */
export async function setArchived(ownerId: string, id: string, archived: boolean): Promise<boolean> {
  const now = new Date();
  const [d] = await db
    .select({ id: deck.id })
    .from(deck)
    .where(and(eq(deck.id, id), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d) return false;
  if (archived) {
    await db.batch([
      db.update(deck).set({ archivedAt: now, updatedAt: now, visibility: "private" }).where(eq(deck.id, id)),
      db.update(shareLink).set({ revokedAt: now }).where(and(eq(shareLink.deckId, id), isNull(shareLink.revokedAt))),
    ]);
  } else {
    await db.update(deck).set({ archivedAt: null, updatedAt: now }).where(eq(deck.id, id));
  }
  return true;
}
