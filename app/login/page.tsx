import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginButton } from "@/components/auth/LoginButton";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/next-path";
import styles from "@/components/auth/auth.module.css";

export const metadata: Metadata = { title: "ログイン · minori space" };

const MESSAGES: Record<string, string> = {
  NOT_ALLOWED: "このアカウントでは入れません。許可されたアカウントでログインしてください。",
};

async function LoginPanel({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const nextRaw = typeof params.next === "string" ? params.next : null;
  const next = safeNextPath(nextRaw);
  const error = typeof params.error === "string" ? params.error : null;

  // 既にログインしていれば、戻り先へ
  if (await getCurrentUser()) redirect(next);

  return (
    <>
      {error && (
        <p className={styles.error} role="alert" data-testid="login-error">
          {MESSAGES[error] ?? "ログインできませんでした。もう一度お試しください。"}
        </p>
      )}
      <LoginButton next={next} />
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 小さな固定の画像で、最適化は要らない */}
        <img src="/brand/minori-mark.webp" width={63} height={56} alt="" />
        <h1 className={styles.brand}>minori space</h1>
        <p className={styles.lead}>スライドを作る・動かす・発表する場所です。許可されたアカウントだけが使えます。</p>
        <Suspense fallback={null}>
          <LoginPanel searchParams={props.searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
