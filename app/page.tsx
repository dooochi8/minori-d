import { Suspense } from "react";
import { DeckViewer } from "@/components/deck/DeckViewer";
import { UserMenu } from "@/components/auth/UserMenu";
import { loadSampleDeck } from "@/lib/deck/sample";
import { requireUser } from "@/lib/auth/session";

/** ログインを確かめてから資料を読む。資料の中身は静的な外枠（shell）に入れない */
async function ProtectedDeck() {
  const user = await requireUser("/");
  const deck = await loadSampleDeck();
  return (
    <DeckViewer
      deckId={deck.id}
      title={deck.title}
      slides={deck.slides}
      account={<UserMenu name={user.name} email={user.email} />}
    />
  );
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <ProtectedDeck />
    </Suspense>
  );
}
