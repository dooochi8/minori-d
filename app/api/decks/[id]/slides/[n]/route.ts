import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getSlide } from "@/lib/deck/store";

const noStore = { "Cache-Control": "private, no-store" };

/** 1 枚分の本文（と台本）を返す。持ち主だけ。?notes=0 なら台本を返さない（投影用の画面） */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/decks/[id]/slides/[n]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401, headers: noStore });
  const { id, n } = await ctx.params;
  const index = /^\d{1,3}$/.test(n) ? Number(n) : NaN;
  if (!Number.isInteger(index) || index < 1) {
    return NextResponse.json({ error: "見つかりません" }, { status: 404, headers: noStore });
  }
  const s = await getSlide(user.id, id, index);
  if (!s) return NextResponse.json({ error: "見つかりません" }, { status: 404, headers: noStore });
  const withNotes = request.nextUrl.searchParams.get("notes") !== "0";
  return NextResponse.json(withNotes ? s : { ...s, notes: null }, { headers: noStore });
}
