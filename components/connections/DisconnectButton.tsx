"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { disconnectClient } from "@/app/actions";
import styles from "./connections.module.css";

export function DisconnectButton({ clientId, name }: { clientId: string; name: string }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const disconnect = () =>
    start(async () => {
      const { ok } = await disconnectClient(clientId).catch(() => ({ ok: false }));
      setFailed(!ok);
      router.refresh();
    });
  return (
    <div>
      <button type="button" className="btn sub small" disabled={pending} onClick={disconnect} aria-label={`${name} の接続を切る`}>
        接続を切る
      </button>
      {failed && <p className={styles.error} role="alert">切れませんでした。もう一度お試しください。</p>}
    </div>
  );
}
