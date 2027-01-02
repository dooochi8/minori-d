"use client";

import { useReducedMotion } from "@/components/motion/useReducedMotion";
import styles from "./editor.module.css";

export function SamplesToggle({ moving, onMoving }: { moving: boolean; onMoving: (on: boolean) => void }) {
  if (useReducedMotion()) return <p className={styles.tip}>お使いの端末が「動きを減らす」設定なので、例は止めてあります。</p>;
  return (
    <label className={styles.toggle}>
      <input type="checkbox" checked={moving} onChange={(e) => onMoving(e.target.checked)} />
      例を動かす
    </label>
  );
}
