import type { Metadata } from "next";
import { Shell } from "@/components/app/Shell";
import { CopyUrl } from "@/components/connections/CopyUrl";
import { DisconnectButton } from "@/components/connections/DisconnectButton";
import styles from "@/components/connections/connections.module.css";
import { requireUser } from "@/lib/auth/session";
import { listConnections } from "@/lib/mcp/access";
import { MCP_URL } from "@/lib/mcp/resource";

export const metadata: Metadata = { title: "AI とつなぐ · minori space" };

const dateFmt = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

export default async function ConnectionsPage() {
  const user = await requireUser("/connections");
  const connections = await listConnections(user.id);
  return (
    <Shell user={user} current="connections">
      <div className={styles.hero}>
        <h1>AI とつなぐ</h1>
        <p>Claude や ChatGPT から、自分の資料を読めるようにします。いまは読むだけで、資料は変わりません。</p>
      </div>
      <div className={styles.panels}>
        <section className={styles.panel}>
          <h2>つなぐ</h2>
          <p>下の URL を、Claude か ChatGPT に登録します。登録すると、この画面のアカウントでログインして許可する画面が開きます。</p>
          <CopyUrl url={MCP_URL} />
          <h3>Claude</h3>
          <p>設定の「コネクタ」で「カスタムコネクタを追加」を選び、URL を貼ります。</p>
          <h3>ChatGPT</h3>
          <p>Web 版の設定で開発者モードを有効にし、新しいアプリを作って URL を貼ります。プランによっては使えません。</p>
          <h3>Claude Code・Codex</h3>
          <p><code>{`claude mcp add --transport http minori-space ${MCP_URL}`}</code></p>
          <p><code>{`codex mcp add minori-space --url ${MCP_URL}`}</code></p>
        </section>
        <section className={styles.panel}>
          <h2>いまつながっているもの</h2>
          {connections.length === 0 ? (
            <p>まだ何もつながっていません。</p>
          ) : (
            <ul className={styles.list} data-testid="connections">
              {connections.map(({ clientId, name, since }) => (
                <li key={clientId} className={styles.item}>
                  <span>
                    <strong>{name}</strong>
                    <span className={styles.since}>{dateFmt.format(since)} から</span>
                  </span>
                  <DisconnectButton clientId={clientId} name={name} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
