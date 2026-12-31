import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { bytesOf, fail, NO_STORE, readJson } from "@/lib/canvas/http";
import { MAX_CANVAS_SLIDES, MAX_SLIDE_BYTES, MAX_THEME_BYTES, slideSchema, themeSchema } from "@/lib/canvas/schema";
import { getCanvasHead, saveCanvasDeck } from "@/lib/canvas/store";
import { MAX_TITLE_LENGTH } from "@/lib/deck/limits";

const patchSchema = z.object({
  rev: z.number().int().min(0),
  saveId: z.string().max(40).optional(),
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH).optional(),
  theme: themeSchema.optional(),
  slides: z.array(slideSchema).max(MAX_CANVAS_SLIDES),
  order: z.array(z.string().max(40)).min(1).max(MAX_CANVAS_SLIDES).optional(),
});

/** 編集のために、資料の名前・型・版を返す。スライドは slides から読む。持ち主だけ */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/canvas/[id]">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const { id } = await ctx.params;
  const deck = await getCanvasHead(user.id, id);
  if (!deck) return fail(404, "見つかりません");
  return NextResponse.json(deck, { headers: NO_STORE });
}

/** 変わった所だけを保存する。手元の版（rev）が古ければ 409 */
export async function PUT(request: NextRequest, ctx: RouteContext<"/api/canvas/[id]">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const body = await readJson(request, patchSchema);
  if (!body.ok) return body.response;
  if (body.data.slides.some((s) => bytesOf(s) > MAX_SLIDE_BYTES)) return fail(413, "1 枚が大きすぎます。画像を減らしてください。");
  if (body.data.theme && bytesOf(body.data.theme) > MAX_THEME_BYTES) return fail(413, "型が大きすぎます。画像を減らしてください。");
  const { id } = await ctx.params;
  const result = await saveCanvasDeck(user.id, id, body.data);
  if (result.ok) return NextResponse.json({ rev: result.rev }, { headers: NO_STORE });
  switch (result.reason) {
    case "conflict":
      return fail(409, "ほかの画面で直されています");
    case "not-found":
      return fail(404, "見つかりません");
    case "too-many":
      return fail(422, `スライドは ${MAX_CANVAS_SLIDES} 枚までです`);
    case "bad-order":
      return fail(422, "スライドの並びが合いません");
  }
}
