/**
 * ログインのあとの戻り先（/login?next=…）を検査する。
 * URL として解き、同じオリジンで、許したパス（/、/templates、/connections、/deck/…、/deck/…/edit）のときだけ戻す。それ以外は /。
 */
const ORIGIN = "http://minori.invalid";

export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return "/";
  }
  if (url.origin !== ORIGIN) return "/";
  // バックスラッシュや制御文字を含むものは、ブラウザの解き方の違いを避けるため断る
  if ([...next].some((c) => c === "\\" || c < " ")) return "/";
  const path = url.pathname;
  const allowed = path === "/" || path === "/templates" || path === "/connections" || /^\/deck\/[A-Za-z0-9_-]+(\/edit)?$/.test(path);
  return allowed ? path + url.search : "/";
}
