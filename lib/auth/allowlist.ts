/**
 * ログインを許すメールの一覧（サーバー側の環境変数 ALLOWED_EMAILS、カンマ区切り）。
 * ブラウザから送られた値では決めない。
 */
export function allowedEmails(): Set<string> {
  return new Set(
    (process.env.ALLOWED_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** 確認済みで、許可リストにあるメールだけ通す */
export function isAllowed(email: string | null | undefined, emailVerified: boolean | null | undefined): boolean {
  if (!email || emailVerified !== true) return false;
  return allowedEmails().has(email.trim().toLowerCase());
}
