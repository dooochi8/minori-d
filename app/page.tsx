import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Shell } from "@/components/app/Shell";
import { DeckThumb } from "@/components/deck/SlideView";
import { ArchiveButton } from "@/components/library/ArchiveButton";
import { ImportPanel } from "@/components/library/ImportPanel";
import { NewDeck } from "@/components/library/NewDeck";
import { requireUser } from "@/lib/auth/session";
import { listTemplates } from "@/lib/canvas/store";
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
  const [decks, templates] = await Promise.all([listDecks(user.id, archived), listTemplates(user.id)]);

  return (
    <Shell user={user} current="decks">
      <div className={styles.hero}>
        <div>
          <h1>スライドを作る</h1>
          <p>型を選んで組み立て、動きを付けて、そのまま発表できます。</p>
        </div>
        <div className={styles.actions}>
          <ImportPanel />
          <NewDeck templates={templates} />
        </div>
      </div>
      <div className={styles.toolbar}>
        <nav className="segmented" aria-label="表示の切り替え">
          <Link href="/" aria-current={!archived ? "page" : undefined}>自分の資料</Link>
          <Link href="/?view=archive" aria-current={archived ? "page" : undefined}>アーカイブ</Link>
        </nav>
      </div>

      <ul className={styles.grid} data-testid="deck-list">
        {decks.map((d) => (
          <li key={d.id} className={styles.card} data-testid="deck-card" data-deck-id={d.id}>
            <Link href={`/deck/${d.id}`} className={styles.cardLink}>
              <span className={styles.thumb}>
                <DeckThumb key={d.updatedAt.getTime()} deckId={d.id} title={d.title} />
              </span>
              <span className={styles.cardText}>
                <span className={styles.cardTitle}>{d.title}</span>
                <span className={styles.cardMeta}>
                  {d.slideCount} 枚 · 更新 {dateFmt.format(d.updatedAt)}
                </span>
              </span>
            </Link>
            <div className={styles.cardActions}>
              {d.kind === "canvas" && !archived && (
                <a className="btn quiet small" href={`/deck/${d.id}/edit`}>編集</a>
              )}
              <ArchiveButton id={d.id} archived={archived} />
            </div>
          </li>
        ))}
        {!archived && (
          <li className={styles.card}>
            <Link href={`/deck/${SAMPLE_DECK_ID}`} className={styles.cardLink}>
              <span className={styles.thumb}>
                <DeckThumb deckId={SAMPLE_DECK_ID} title="サンプル資料" />
              </span>
              <span className={styles.cardText}>
                <span className={styles.cardTitle}>サンプル資料（同梱）</span>
                <span className={styles.cardMeta}>5 枚 · 取り込む HTML の見本</span>
              </span>
            </Link>
          </li>
        )}
        {archived && decks.length === 0 && (
          <li className={styles.empty}>
            <h2>アーカイブした資料はありません</h2>
            <p>一覧から外した資料は、ここから戻せます。</p>
          </li>
        )}
      </ul>
    </Shell>
  );
}

export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={null}>
      <Library searchParams={props.searchParams} />
    </Suspense>
  );
}
