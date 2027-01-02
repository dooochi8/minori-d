import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginButton } from "@/components/auth/LoginButton";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/next-path";
import styles from "@/components/auth/auth.module.css";

export const metadata: Metadata = { title: "ログイン · minori space" };

const MESSAGES = new Map([
  ["NOT_ALLOWED", "このアカウントでは入れません。許可されたアカウントでログインしてください。"],
  ["invalid_client", "このアプリからはつなげません。Claude・Claude Code・ChatGPT・Codex だけを受け付けています。"],
  ["invalid_redirect", "つなぐ相手の戻り先が、登録されたものと違います。つなぐ操作をやり直してください。"],
]);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const nextRaw = typeof params.next === "string" ? params.next : null;
  const next = safeNextPath(nextRaw);
  const error = typeof params.error === "string" ? params.error : null;

  const connecting = typeof params.sig === "string" && typeof params.client_id === "string";

  // 既にログインしていれば、戻り先へ
  if (!connecting && await getCurrentUser()) redirect(next);

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <img src="/brand/minori-space-mark.svg" width={63} height={56} alt="" />
        <h1 className={styles.brand}>minori space</h1>
        <p className={styles.lead}>
          {connecting
            ? "AI から資料を読めるようにするため、ログインしてください。次の画面で、許可するかを選べます。"
            : "スライドを作る・動かす・発表する場所です。許可されたアカウントだけが使えます。"}
        </p>
        {error && (
          <p className={styles.error} role="alert" data-testid="login-error">
            {MESSAGES.get(error) ?? "ログインできませんでした。もう一度お試しください。"}
          </p>
        )}
        <LoginButton next={next} />
      </div>
    </main>
  );
}
