import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { DeckViewer } from "@/components/deck/DeckViewer";
import { getSharedDeck } from "@/lib/deck/share";

export const metadata: Metadata = {
  title: "共有された資料",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** 共有のページ（ログイン不要）。公開用のタイトルと目次だけを渡し、台本はどこにも入れない */
async function SharedDeck({ params }: { params: PageProps<"/s/[token]">["params"] }) {
  const { token } = await params;
  // 期限を調べるのにいまの時刻を読むので、事前の描画から外す
  await io();
  const deck = await getSharedDeck(token);
  if (!deck) notFound();
  return (
    <DeckViewer
      deckId={deck.deckId}
      title={deck.title}
      outline={deck.slides}
      slideEndpoint={`/api/s/${token}/slides`}
      shared
    />
  );
}

export default function SharedPage(props: PageProps<"/s/[token]">) {
  return (
    <Suspense fallback={null}>
      <SharedDeck params={props.params} />
    </Suspense>
  );
}
