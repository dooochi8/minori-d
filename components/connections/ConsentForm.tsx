"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import styles from "./connections.module.css";

export function ConsentForm() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const answer = async (accept: boolean) => {
    setBusy(true);
    setFailed(false);
    const { data, error } = await authClient.oauth2.consent({ accept });
    if (error || !data) {
      setBusy(false);
      setFailed(true);
      return;
    }
    window.location.assign(data.url);
  };

  return (
    <>
      <div className={styles.answers}>
        <button type="button" className="btn sub" disabled={busy} onClick={() => answer(false)}>許可しない</button>
        <button type="button" className="btn" disabled={busy} onClick={() => answer(true)}>許可する</button>
      </div>
      {failed && (
        <p className={styles.error} role="alert">
          許可を送れませんでした。時間がたつと無効になるので、つなぐ操作を Claude・ChatGPT の側からやり直してください。
        </p>
      )}
    </>
  );
}
