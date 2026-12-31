import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { fail, NO_STORE } from "@/lib/canvas/http";
import { MAX_CANVAS_SLIDES } from "@/lib/canvas/schema";
import { getCanvasPage } from "@/lib/canvas/store";

/** 編集のために、スライドを前から順に返す。1 回に収まらない分は、next を from に付けて読む。持ち主だけ */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/canvas/[id]/slides">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const from = Number(request.nextUrl.searchParams.get("from") ?? "0");
  if (!Number.isInteger(from) || from < 0 || from > MAX_CANVAS_SLIDES * 2) return fail(400, "読む場所が正しくありません");
  const { id } = await ctx.params;
  const page = await getCanvasPage(user.id, id, from);
  if (!page) return fail(404, "見つかりません");
  return NextResponse.json(page, { headers: NO_STORE });
}
