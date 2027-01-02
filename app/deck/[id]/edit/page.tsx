import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditorLoader } from "@/components/editor/Editor";
import { requireUser } from "@/lib/auth/session";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = { title: "編集 · minori space" };

export default async function EditPage({ params }: PageProps<"/deck/[id]/edit">) {
  const { id } = await params;
  const user = await requireUser(`/deck/${id}/edit`);
  const deck = await getDeckOutline(user.id, id);
  // 取り込んだ HTML の資料と、アーカイブした資料は、画面では直せない
  if (!deck || deck.kind !== "canvas" || deck.archivedAt) notFound();
  return <EditorLoader deckId={deck.id} />;
}
