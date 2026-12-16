"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import styles from "./auth.module.css";

type Props = { name: string; email: string };

/** アカウントのメニュー（名前とメール・ログアウト） */
export function UserMenu({ name, email }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const logout = async () => {
    setBusy(true);
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className={styles.menu}>
      <button
        type="button"
        className={styles.avatar}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={email}
      >
        {(name || email).slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className={styles.popover} role="menu">
          <p className={styles.who}>
            <strong>{name}</strong>
            <span>{email}</span>
          </p>
          <button type="button" role="menuitem" className={styles.menuItem} onClick={logout} disabled={busy}>
            ログアウト
          </button>
        </div>
      )}
    </div>
  );
}
