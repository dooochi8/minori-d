import type { Metadata } from "next";
import Link from "next/link";
import { ConsentForm } from "@/components/connections/ConsentForm";
import styles from "@/components/connections/connections.module.css";
import { requireUser } from "@/lib/auth/session";
import { findClientName } from "@/lib/mcp/access";

export const metadata: Metadata = { title: "接続の許可 · minori space" };

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function destination(redirectUri: string | string[] | undefined): string | null {
  if (typeof redirectUri !== "string" || !URL.canParse(redirectUri)) return null;
  const { hostname, host } = new URL(redirectUri);
  return LOOPBACK.has(hostname) ? `このパソコンの中のアプリ（${host}）` : host;
}

export default async function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  const user = await requireUser("/connections");
  const { client_id: clientId, redirect_uri: redirectUri } = await searchParams;
  const name = typeof clientId === "string" ? await findClientName(clientId) : null;
  const to = destination(redirectUri);

  return (
    <main className={styles.page}>
      <div className={styles.consent}>
        {name && to ? (
          <>
            <h1>{name} に資料を見せますか？</h1>
            <dl className={styles.facts}>
              <dt>アカウント</dt>
              <dd>{user.email}</dd>
              <dt>許可のあとの行き先</dt>
              <dd data-testid="consent-destination">{to}</dd>
            </dl>
            <p>許可すると、{name} は次のことができます。</p>
            <ul>
              <li>自分の資料の一覧を見る</li>
              <li>スライドの文章・部品・動き・台本を読む</li>
              <li>会社の型の名前を見る</li>
            </ul>
            <p>資料を変えることと、共有リンクを作ることはできません。接続は「AI とつなぐ」の画面でいつでも切れます。自分でつなぐ操作をしていないときは、許可しないでください。</p>
            <ConsentForm />
          </>
        ) : (
          <>
            <h1>この許可の画面は使えません</h1>
            <p>つなぐ操作を、Claude・ChatGPT の側からやり直してください。</p>
            <p><Link href="/connections">「AI とつなぐ」を開く</Link></p>
          </>
        )}
      </div>
    </main>
  );
}
