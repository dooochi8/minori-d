import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { deck, shareLink, slide } from "@/lib/db/schema";
import { listCanvasOutline, renderCanvasSlide } from "@/lib/canvas/read";
import { hashToken, resolveShareToken } from "./share-token";

/** 共有リンクの期限（既定 30 日） */
export const SHARE_DAYS = 30;


export type ShareStatus = { active: true; expiresAt: Date } | { active: false; expiresAt: null };

/** 持ち主用：いまの共有の状態（期限切れは無効として扱う） */
export async function getShareStatus(ownerId: string, deckId: string): Promise<ShareStatus | null> {
  const [d] = await db
    .select({ visibility: deck.visibility, archivedAt: deck.archivedAt })
    .from(deck)
    .where(and(eq(deck.id, deckId), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d) return null;
  const [link] = await db
    .select({ expiresAt: shareLink.expiresAt })
    .from(shareLink)
    .where(and(eq(shareLink.deckId, deckId), isNull(shareLink.revokedAt), gt(shareLink.expiresAt, new Date())))
    .limit(1);
  if (d.visibility !== "link" || d.archivedAt || !link) return { active: false, expiresAt: null };
  return { active: true, expiresAt: link.expiresAt };
}

/**
 * 持ち主用：リンクを作る（作り直す）。古いリンクは同じトランザクションで無効にする。
 * トークンは 256 ビットの乱数。返すのはこのときだけで、DB にはハッシュしか残さない。
 */
export async function createShareLink(ownerId: string, deckId: string): Promise<{ token: string; expiresAt: Date } | null> {
  const [d] = await db
    .select({ archivedAt: deck.archivedAt })
    .from(deck)
    .where(and(eq(deck.id, deckId), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d || d.archivedAt) return null;

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SHARE_DAYS * 24 * 60 * 60 * 1000);
  await db.batch([
    db
      .update(shareLink)
      .set({ revokedAt: now })
      .where(and(eq(shareLink.deckId, deckId), isNull(shareLink.revokedAt))),
    db.insert(shareLink).values({ id: randomUUID(), deckId, tokenHash: hashToken(token), expiresAt, createdAt: now }),
    db.update(deck).set({ visibility: "link" }).where(and(eq(deck.id, deckId), eq(deck.ownerId, ownerId))),
  ]);
  return { token, expiresAt };
}

/** 持ち主用：自分だけに戻す（リンクを無効にする） */
export async function revokeShareLinks(ownerId: string, deckId: string): Promise<boolean> {
  const [d] = await db
    .select({ id: deck.id })
    .from(deck)
    .where(and(eq(deck.id, deckId), eq(deck.ownerId, ownerId)))
    .limit(1);
  if (!d) return false;
  await db.batch([
    db
      .update(shareLink)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLink.deckId, deckId), isNull(shareLink.revokedAt))),
    db.update(deck).set({ visibility: "private" }).where(eq(deck.id, deckId)),
  ]);
  return true;
}

export type SharedDeck = { deckId: string; title: string; slides: { index: number; title: string }[] };

export async function getSharedDeck(token: string): Promise<SharedDeck | null> {
  const d = await resolveShareToken(token);
  if (!d) return null;
  const rows =
    d.kind === "canvas"
      ? await listCanvasOutline(d.deckId)
      : await db
          .select({ index: slide.position, title: slide.title })
          .from(slide)
          .where(eq(slide.deckId, d.deckId))
          .orderBy(slide.position);
  return { deckId: d.deckId, title: d.title, slides: rows };
}

/** 公開用：1 枚の本文だけ。台本は返さない */
export async function getSharedSlide(token: string, index: number): Promise<{ index: number; title: string; html: string } | null> {
  const d = await resolveShareToken(token);
  if (!d) return null;
  if (d.kind === "canvas") {
    const s = await renderCanvasSlide(d.deckId, index);
    return s && { index: s.index, title: s.title, html: s.html };
  }
  const [row] = await db
    .select({ index: slide.position, title: slide.title, html: slide.html })
    .from(slide)
    .where(and(eq(slide.deckId, d.deckId), eq(slide.position, index)))
    .limit(1);
  return row ?? null;
}
