import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { resolveShareToken } from "@/lib/deck/share-token";

const SHARED_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const NOT_FOUND_HTML =
  '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
  "<title>見つかりません</title></head><body style=\"font-family:system-ui,sans-serif;padding:48px\">" +
  "<h1>見つかりません</h1><p>リンクが無効になったか、期限が切れたか、URL が違います。</p></body></html>";

/**
 * 1. 共有のページ（/s/…）：ストリーミングが始まると 404 を返せないので、ここでトークンを確かめ、
 *    合わなければ理由によらず同じ 404 を返す（Next.js の案内のとおり）。ページ側でももう一度確かめる。
 * 2. それ以外：画面の行き先を変える（ログイン画面に戻す）だけ。ここではクッキーがあるかしか見ない。
 *    ログインと持ち主の確認は、各ページ・各サーバー処理で行う。
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const shared = /^\/s\/([^/]+)$/.exec(pathname);
  if (shared) {
    const ok = await resolveShareToken(decodeURIComponent(shared[1]));
    if (ok) return NextResponse.next();
    return new NextResponse(NOT_FOUND_HTML, {
      status: 404,
      headers: { ...SHARED_HEADERS, "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (getSessionCookie(request)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // ログインなしで通すもの：ログイン画面、/api（Better Auth の /api/auth/* と、各 API は自分で確かめる）、静的なファイル。
  // 共有のページ（/s/…）は上でトークンを確かめる
  matcher: ["/((?!api/|login|_next/static|_next/image|favicon.ico|icon.svg|brand/|robots.txt).*)"],
};
