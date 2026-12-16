import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { UserMenu } from "@/components/auth/UserMenu";
import { ImportPanel } from "@/components/library/ImportPanel";
import { ArchiveButton } from "@/components/library/ArchiveButton";
import { requireUser } from "@/lib/auth/session";
import { listDecks } from "@/lib/deck/store";
import { SAMPLE_DECK_ID } from "@/lib/deck/sample";
import styles from "@/components/library/library.module.css";

export const metadata: Metadata = { title: "自分の資料 · minori space" };

const dateFmt = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

async function Library({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const user = await requireUser("/");
  const { view } = await searchParams;
  const archived = view === "archive";
  const decks = await listDecks(user.id, archived);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>minori space</span>
        <span className={styles.spacer} />
        <UserMenu name={user.name} email={user.email} />
      </header>
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <nav className={styles.tabs} aria-label="表示の切り替え">
            <Link href="/" className={styles.tab} aria-current={!archived ? "page" : undefined}>
              自分の資料
            </Link>
            <Link href="/?view=archive" className={styles.tab} aria-current={archived ? "page" : undefined}>
              アーカイブ
            </Link>
          </nav>
          {!archived && <ImportPanel />}
        </div>

        <ul className={styles.grid} data-testid="deck-list">
          {!archived && (
            <li className={styles.card}>
              <Link href={`/deck/${SAMPLE_DECK_ID}`} className={styles.cardLink}>
                <span className={styles.cardTitle}>サンプル資料（同梱）</span>
                <span className={styles.cardMeta}>5 枚 · 取り込む HTML の見本</span>
              </Link>
            </li>
          )}
          {decks.map((d) => (
            <li key={d.id} className={styles.card} data-testid="deck-card" data-deck-id={d.id}>
              <Link href={`/deck/${d.id}`} className={styles.cardLink}>
                <span className={styles.cardTitle}>{d.title}</span>
                <span className={styles.cardMeta}>
                  {d.slideCount} 枚 · 更新 {dateFmt.format(d.updatedAt)}
                </span>
              </Link>
              <ArchiveButton id={d.id} archived={archived} />
            </li>
          ))}
        </ul>
        {decks.length === 0 && (
          <p className={styles.empty}>
            {archived ? "アーカイブした資料はありません。" : "まだ取り込んだ資料はありません。「HTML を取り込む」から始めます。"}
          </p>
        )}
      </main>
    </div>
  );
}

export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={null}>
      <Library searchParams={props.searchParams} />
    </Suspense>
  );
}
