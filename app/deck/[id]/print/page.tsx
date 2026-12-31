import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PrintDeck } from "@/components/deck/PrintDeck";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = { title: "PDF にする · minori space" };

async function ProtectedPrint({ params }: { params: PageProps<"/deck/[id]/print">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/deck/${id}/print`);
  const deck = await getDeckOutline(user.id, id);
  if (!deck) notFound();
  return <PrintDeck deckId={deck.id} title={deck.title} outline={deck.slides} />;
}

export default function PrintPage(props: PageProps<"/deck/[id]/print">) {
  return (
    <Suspense fallback={null}>
      <ProtectedPrint params={props.params} />
    </Suspense>
  );
}
