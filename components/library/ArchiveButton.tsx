"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDeckArchived } from "@/app/actions";
import styles from "./library.module.css";

export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className={styles.cardAction}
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
