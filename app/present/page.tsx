import type { Metadata } from "next";
import { Suspense } from "react";
import { Projector } from "@/components/deck/Projector";
import { loadSampleDeck } from "@/lib/deck/sample";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "投影 · minori space",
};

async function ProtectedProjector() {
  await requireUser("/");
  const deck = await loadSampleDeck();
  return <Projector deckId={deck.id} slides={deck.slides} />;
}

export default function PresentPage() {
  return (
    <Suspense fallback={null}>
      <ProtectedProjector />
    </Suspense>
  );
}
