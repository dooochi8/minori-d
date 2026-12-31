import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { bytesOf, fail, NO_STORE, readJson } from "@/lib/canvas/http";
import { MAX_THEME_BYTES, themeSchema } from "@/lib/canvas/schema";
import { deleteTemplate, getTemplateTheme, updateTemplate } from "@/lib/canvas/store";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/templates/[id]">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const { id } = await ctx.params;
  const theme = await getTemplateTheme(user.id, id);
  if (!theme) return fail(404, "見つかりません");
  return NextResponse.json({ theme }, { headers: NO_STORE });
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/templates/[id]">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const body = await readJson(request, themeSchema);
  if (!body.ok) return body.response;
  if (bytesOf(body.data) > MAX_THEME_BYTES) return fail(413, "型が大きすぎます。背景の画像を外してください。");
  const { id } = await ctx.params;
  if (!(await updateTemplate(user.id, id, body.data))) return fail(404, "見つかりません");
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/templates/[id]">) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const { id } = await ctx.params;
  if (!(await deleteTemplate(user.id, id))) return fail(404, "見つかりません");
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
