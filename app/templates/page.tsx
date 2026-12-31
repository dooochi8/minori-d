import type { Metadata } from "next";
import { Suspense } from "react";
import { Shell } from "@/components/app/Shell";
import { TemplateStudio } from "@/components/templates/TemplateStudio";
import { requireUser } from "@/lib/auth/session";
import { listTemplates } from "@/lib/canvas/store";

export const metadata: Metadata = { title: "会社の型 · minori space" };

async function Templates() {
  const user = await requireUser("/templates");
  const templates = await listTemplates(user.id);
  return (
    <Shell user={user} current="templates">
      <TemplateStudio templates={templates} />
    </Shell>
  );
}

export default function TemplatesPage() {
  return (
    <Suspense fallback={null}>
      <Templates />
    </Suspense>
  );
}
