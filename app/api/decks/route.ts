import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { createDeck } from "@/lib/deck/store";
import { formatError, utf8Bytes, validateDeckHtml } from "@/lib/deck/validate";
import { MAX_FILE_BYTES, MAX_TITLE_LENGTH } from "@/lib/deck/limits";

const noStore = { "Cache-Control": "no-store" };
/** JSON の包み（タイトルなど）のぶんの余裕 */
const MAX_REQUEST_BYTES = Math.ceil(MAX_FILE_BYTES * 1.1) + 4096;

/** HTML の資料を取り込む。ログインした本人だけ */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "ログインしてください" }, { status: 401, headers: noStore });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_REQUEST_BYTES) {
    return NextResponse.json({ errors: ["ファイル全体：ファイルが 1 MiB を超えている"] }, { status: 413, headers: noStore });
  }
  const raw = await request.text();
  if (utf8Bytes(raw) > MAX_REQUEST_BYTES) {
    return NextResponse.json({ errors: ["ファイル全体：ファイルが 1 MiB を超えている"] }, { status: 413, headers: noStore });
  }

  let body: { html?: unknown; title?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ errors: ["送られてきたデータを読めない"] }, { status: 400, headers: noStore });
  }
  if (typeof body.html !== "string") {
    return NextResponse.json({ errors: ["HTML がない"] }, { status: 400, headers: noStore });
  }

  const result = validateDeckHtml(body.html);
  if (!result.ok) {
    return NextResponse.json({ errors: result.errors.map(formatError) }, { status: 422, headers: noStore });
  }

  const given = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  const title = (given || result.slides[0].title).slice(0, MAX_TITLE_LENGTH);
  const id = await createDeck(user.id, title, result.slides);
  return NextResponse.json({ id, title, slideCount: result.slides.length }, { status: 201, headers: noStore });
}
