import type { Metadata } from "next";
import { Shell } from "@/components/app/Shell";
import { TemplateStudio } from "@/components/templates/TemplateStudio";
import { requireUser } from "@/lib/auth/session";
import { listTemplates } from "@/lib/canvas/store";

export const metadata: Metadata = { title: "会社の型 · minori space" };

export default async function TemplatesPage() {
  const user = await requireUser("/templates");
  const templates = await listTemplates(user.id);
  return (
    <Shell user={user} current="templates">
      <TemplateStudio templates={templates} />
    </Shell>
  );
}
