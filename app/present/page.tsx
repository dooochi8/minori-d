import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Projector } from "@/components/deck/Projector";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = {
  title: "投影 · minori space",
};

async function ProtectedProjector({ searchParams }: { searchParams: PageProps<"/present">["searchParams"] }) {
  const user = await requireUser("/");
  const { deck: deckId, session } = await searchParams;
  if (typeof deckId !== "string") notFound();
  const deck = await getDeckOutline(user.id, deckId);
  if (!deck) notFound();
  return <Projector deckId={deck.id} sessionId={typeof session === "string" ? session : null} outline={deck.slides} />;
}

export default function PresentPage(props: PageProps<"/present">) {
  return (
    <Suspense fallback={null}>
      <ProtectedProjector searchParams={props.searchParams} />
    </Suspense>
  );
}
