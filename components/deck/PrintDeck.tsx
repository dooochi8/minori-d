"use client";

import { useCallback, useEffect, useState } from "react";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { SlideFrame } from "./SlideFrame";
import { useSlideStore } from "./useSlideStore";
import styles from "./print.module.css";

type Props = { deckId: string; title: string; outline: { index: number; title: string }[] };

const PAPER = `@page{size:${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px;margin:0}`;
const AT_ONCE = 4;

export function PrintDeck({ deckId, title, outline }: Props) {
  const { store, failed, ensure, forgetFailures } = useSlideStore(deckId, { notes: false });
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set());
  const total = outline.length;
  const ready = total > 0 && drawn.size === total;

  useEffect(() => {
    const waiting = outline.filter((s) => !store[s.index] && !failed.has(s.index));
    waiting.slice(0, AT_ONCE).forEach((s) => ensure(s.index));
  }, [outline, store, failed, ensure]);

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => window.print(), 100);
    return () => clearTimeout(timer);
  }, [ready]);

  const onDrawn = useCallback((index: number) => setDrawn((s) => (s.has(index) ? s : new Set(s).add(index))), []);

  return (
    <div className={styles.page}>
      <style>{PAPER}</style>
      <header className={styles.bar}>
        <h1 className={styles.title}>{title}</h1>
        <span role="status" data-testid="print-state">
          {failed.size > 0
            ? `読み込めなかったページ：${[...failed].sort((a, b) => a - b).join("、")}`
            : ready
              ? `${total} 枚の準備ができました。印刷の画面で、送信先を「PDF に保存」にしてください。`
              : `読み込んでいます…（${drawn.size} / ${total}）`}
        </span>
        {failed.size > 0 ? (
          <button type="button" className="btn small" onClick={forgetFailures}>もう一度読み込む</button>
        ) : (
          <button type="button" className="btn small" disabled={!ready} onClick={() => window.print()}>印刷の画面を開く</button>
        )}
      </header>
      <main>
        {outline.map((s) => (
          <div key={s.index} className={styles.sheet} data-testid="print-sheet">
            {store[s.index] && <SlideFrame html={store[s.index].html} scale={1} title={s.title} onLoad={() => onDrawn(s.index)} />}
          </div>
        ))}
      </main>
    </div>
  );
}
