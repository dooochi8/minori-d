import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Projector } from "@/components/deck/Projector";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = {
  title: "投影 · minori space",
};

export default async function PresentPage({ searchParams }: PageProps<"/present">) {
  const user = await requireUser("/");
  const { deck: deckId, session } = await searchParams;
  if (typeof deckId !== "string") notFound();
  const deck = await getDeckOutline(user.id, deckId);
  if (!deck) notFound();
  return <Projector deckId={deck.id} sessionId={typeof session === "string" ? session : null} outline={deck.slides} />;
}
