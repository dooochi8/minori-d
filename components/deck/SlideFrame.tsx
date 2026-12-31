"use client";

import { useMemo } from "react";
import { buildSlideSrcDoc } from "@/lib/deck/srcdoc";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import styles from "./deck.module.css";

type Props = {
  html: string;
  /** 1280×720 に対する倍率 */
  scale: number;
  title: string;
  loading?: "eager" | "lazy";
  /** 浮き出しを動かすか（サムネイルでは動かさない） */
  animate?: boolean;
  onLoad?: () => void;
};

/**
 * 1 枚のスライドを描く部品。本文・サムネイルの両方でこれを使う。
 * 1280×720 CSS px で組み、transform で縦横同じ比率に縮める（文字の折り返しは変わらない）。
 * iframe は sandbox（権限なし）で隔離し、クリックと Tab の移動の対象から外す。
 */
export function SlideFrame({ html, scale, title, loading = "eager", animate = false, onLoad }: Props) {
  const srcDoc = useMemo(() => buildSlideSrcDoc(html, { animate }), [html, animate]);
  return (
    <div className={styles.frameBox} style={{ width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale }}>
      <iframe
        className={styles.frame}
        title={title}
        sandbox=""
        srcDoc={srcDoc}
        tabIndex={-1}
        aria-hidden="true"
        loading={loading}
        onLoad={onLoad}
        width={SLIDE_WIDTH}
        height={SLIDE_HEIGHT}
        style={{ transform: `scale(${scale})` }}
      />
    </div>
  );
}
