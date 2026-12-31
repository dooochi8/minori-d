import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EditorLoader } from "@/components/editor/Editor";
import { requireUser } from "@/lib/auth/session";
import { listTemplates } from "@/lib/canvas/store";
import { getDeckOutline } from "@/lib/deck/store";

export const metadata: Metadata = { title: "編集 · minori space" };

async function ProtectedEditor({ params }: { params: PageProps<"/deck/[id]/edit">["params"] }) {
  const { id } = await params;
  const user = await requireUser(`/deck/${id}/edit`);
  const deck = await getDeckOutline(user.id, id);
  // 取り込んだ HTML の資料と、アーカイブした資料は、画面では直せない
  if (!deck || deck.kind !== "canvas" || deck.archivedAt) notFound();
  return <EditorLoader deckId={deck.id} templates={await listTemplates(user.id)} />;
}

export default function EditPage(props: PageProps<"/deck/[id]/edit">) {
  return (
    <Suspense fallback={null}>
      <ProtectedEditor params={props.params} />
    </Suspense>
  );
}
