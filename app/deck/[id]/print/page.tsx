import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PrintDeck } from "@/components/deck/PrintDeck";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

const findOwnDeck = cache(async (id: string) => {
  const user = await requireUser(`/deck/${id}/print`);
  return getDeckOutline(user.id, id);
});

export async function generateMetadata({ params }: PageProps<"/deck/[id]/print">): Promise<Metadata> {
  const deck = await findOwnDeck((await params).id);
  return { title: deck?.title ?? "PDF にする · minori space" };
}

export default async function PrintPage({ params }: PageProps<"/deck/[id]/print">) {
  const deck = await findOwnDeck((await params).id);
  if (!deck) notFound();
  return <PrintDeck deckId={deck.id} title={deck.title} outline={deck.slides} />;
}
