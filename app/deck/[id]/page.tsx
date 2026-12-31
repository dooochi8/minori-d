import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DeckViewer } from "@/components/deck/DeckViewer";
import { UserMenu } from "@/components/auth/UserMenu";
import { ExportPanel, type PowerPointAccess } from "@/components/deck/ExportPanel";
import { SharePanel } from "@/components/deck/SharePanel";
import { SAMPLE_DECK_ID } from "@/lib/deck/sample";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = { title: "資料 · minori space" };

/** ログインと持ち主を確かめてから、目次だけを渡す（本文はページごとに API から取る） */
async function ProtectedDeck({ params }: { params: PageProps<"/deck/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/deck/${id}`);
  const deck = await getDeckOutline(user.id, id);
  if (!deck) notFound();
  const powerPoint: PowerPointAccess = deck.kind !== "canvas" ? "imported" : deck.archivedAt ? "archived" : "available";
  return (
    <DeckViewer
      deckId={deck.id}
      title={deck.title}
      outline={deck.slides}
      backHref="/"
      editHref={powerPoint === "available" ? `/deck/${deck.id}/edit` : undefined}
      share={deck.id !== SAMPLE_DECK_ID && !deck.archivedAt ? <SharePanel deckId={deck.id} /> : undefined}
      exporter={<ExportPanel deckId={deck.id} powerPoint={powerPoint} />}
      account={<UserMenu name={user.name} email={user.email} />}
    />
  );
}

export default function DeckPage(props: PageProps<"/deck/[id]">) {
  return (
    <Suspense fallback={null}>
      <ProtectedDeck params={props.params} />
    </Suspense>
  );
}
