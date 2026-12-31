"use client";

import { useEffect, useRef } from "react";
import styles from "./deck.module.css";

type Props = { label: string; open: boolean; onOpen: (open: boolean) => void; children: React.ReactNode };

export function HeaderPanel({ label, open, onOpen, children }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPress = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrap.current?.contains(e.target)) onOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onOpen(false);
      wrap.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onPress);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpen]);
  return (
    <div className={styles.shareWrap} ref={wrap}>
      <button type="button" className={styles.toolButton} aria-expanded={open} onClick={() => onOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className={styles.sharePanel} role="dialog" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );
}
