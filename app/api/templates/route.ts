import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { bytesOf, fail, NO_STORE, readJson } from "@/lib/canvas/http";
import { MAX_THEME_BYTES, themeSchema } from "@/lib/canvas/schema";
import { createTemplate, listTemplates } from "@/lib/canvas/store";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  return NextResponse.json({ templates: await listTemplates(user.id) }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "ログインしてください");
  const body = await readJson(request, themeSchema);
  if (!body.ok) return body.response;
  if (bytesOf(body.data) > MAX_THEME_BYTES) return fail(413, "型が大きすぎます。背景の画像を外してください。");
  return NextResponse.json({ id: await createTemplate(user.id, body.data) }, { status: 201, headers: NO_STORE });
}
