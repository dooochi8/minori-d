import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * 画面の行き先を変える（ログイン画面に戻す）ことだけに使う。
 * ここではクッキーがあるかしか見ない。ログインと持ち主の確認は、各ページ・各サーバー処理で行う。
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // ログインなしで通すもの：ログイン画面、/api（Better Auth の /api/auth/* と、各 API は自分で確かめる）、静的なファイル
  matcher: ["/((?!api/|login|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
