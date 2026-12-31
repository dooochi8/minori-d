import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { fail, NO_STORE, readJson } from "@/lib/canvas/http";
import { buildSlide, LAYOUT_KEYS, type LayoutKey } from "@/lib/canvas/layouts";
import { createCanvasDeck, getTemplateTheme } from "@/lib/canvas/store";
import { MAX_TITLE_LENGTH } from "@/lib/deck/limits";

const bodySchema = z.object({
  title: z.string().trim().max(MAX_TITLE_LENGTH).optional(),
  templateId: z.string().max(60),
  /** はじめに入れておくスライドのひな形 */
  layouts: z.array(z.enum(LAYOUT_KEYS as [LayoutKey, ...LayoutKey[]])).min(1).max(20),
});

/** 画面で作る資料を新しく作る */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const body = await readJson(request, bodySchema);
  if (!body.ok) return body.response;
  const theme = await getTemplateTheme(user.id, body.data.templateId);
  if (!theme) return fail(404, "型が見つかりません");
  const title = body.data.title || "無題の資料";
  const slides = body.data.layouts.map((k) => buildSlide(k, theme));
  // 名前を付けて作ったときは、表紙にもその名前を入れておく
  const cover = body.data.title ? slides[0].els.find((e) => e.role === "title") : undefined;
  if (cover?.t === "text" && slides[0].master === "cover") cover.s = title;
  const id = await createCanvasDeck(user.id, title, theme, slides);
  return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
}
