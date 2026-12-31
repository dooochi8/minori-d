import { NextResponse, type NextRequest } from "next/server";
import { getSharedSlide } from "@/lib/deck/share";
import { SHARED_HEADERS } from "@/lib/deck/share-headers";

/** 共有リンクから 1 枚分の本文を返す（ログイン不要・台本なし）。合わなければ理由によらず同じ 404 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/s/[token]/slides/[n]">) {
  const { token, n } = await ctx.params;
  const index = /^\d{1,3}$/.test(n) ? Number(n) : 0;
  const s = index >= 1 ? await getSharedSlide(token, index) : null;
  if (!s) return NextResponse.json({ error: "見つかりません" }, { status: 404, headers: SHARED_HEADERS });
  return NextResponse.json({ index: s.index, title: s.title, html: s.html, notes: null }, { headers: SHARED_HEADERS });
}
