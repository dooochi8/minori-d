import { DeckViewer } from "@/components/deck/DeckViewer";
import { loadSampleDeck } from "@/lib/deck/sample";

export default async function Home() {
  const deck = await loadSampleDeck();
  return <DeckViewer title={deck.title} slides={deck.slides} />;
}
