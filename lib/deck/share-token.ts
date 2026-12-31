import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { deck, shareLink } from "@/lib/db/schema";

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");
/** 32 バイトの乱数を base64url にしたもの */
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * トークンから、いま見せてよい資料を引く。
 * 「資料とリンクの組み合わせ・期限・無効・公開範囲・アーカイブ」を毎回確かめ、どれかが合わなければ null。
 */
export async function resolveShareToken(token: string): Promise<{ deckId: string; title: string; kind: "html" | "canvas" } | null> {
  if (!TOKEN_RE.test(token)) return null;
  const [row] = await db
    .select({ deckId: deck.id, title: deck.title, kind: deck.kind })
    .from(shareLink)
    .innerJoin(deck, eq(deck.id, shareLink.deckId))
    .where(
      and(
        eq(shareLink.tokenHash, hashToken(token)),
        isNull(shareLink.revokedAt),
        gt(shareLink.expiresAt, new Date()),
        eq(deck.visibility, "link"),
        isNull(deck.archivedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}
