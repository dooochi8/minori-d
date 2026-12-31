"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDeckArchived } from "@/app/actions";

export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn quiet small"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setDeckArchived(id, !archived);
          router.refresh();
        })
      }
    >
      {archived ? "戻す" : "アーカイブ"}
    </button>
  );
}
