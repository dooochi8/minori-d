"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import styles from "./auth.module.css";

type Props = { next: string };

export function LoginButton({ next }: Props) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const login = async () => {
    setBusy(true);
    setFailed(false);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: `/login?next=${encodeURIComponent(next)}`,
    });
    if (error) {
      setBusy(false);
      setFailed(true);
    }
  };

  return (
    <>
      <button type="button" className={styles.google} onClick={login} disabled={busy}>
        {busy ? "Google に移動しています…" : "Google でログイン"}
      </button>
      {failed && <p className={styles.error}>ログインを始められませんでした。時間をおいてもう一度お試しください。</p>}
    </>
  );
}
