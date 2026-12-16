import type { Metadata } from "next";
import { Projector } from "@/components/deck/Projector";
import { loadSampleDeck } from "@/lib/deck/sample";

export const metadata: Metadata = {
  title: "投影 · minori space",
};

export default async function PresentPage() {
  const deck = await loadSampleDeck();
  return <Projector deckId={deck.id} slides={deck.slides} />;
}
