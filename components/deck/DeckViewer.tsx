"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Slide } from "@/lib/deck/types";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { SlideFrame } from "./SlideFrame";
import styles from "./deck.module.css";

type Props = {
  title: string;
  slides: Slide[];
};

const THUMB_WIDTH = 208;

/** `#3` のような番号を読む。範囲の外や数字でないときは 1 */
function pageFromHash(hash: string, total: number): number {
  const m = /^#(\d+)$/.exec(hash);
  if (!m) return 1;
  const n = Number(m[1]);
  return n >= 1 && n <= total ? n : 1;
}

function useFitScale(ref: React.RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      const s = Math.min(width / SLIDE_WIDTH, height / SLIDE_HEIGHT);
      setScale(s > 0 ? s : 0);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

export function DeckViewer({ title, slides }: Props) {
  const total = slides.length;
  const [page, setPage] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [tab, setTab] = useState<"toc" | "thumbs">("toc");
  const stageRef = useRef<HTMLDivElement>(null);
  const scale = useFitScale(stageRef);

  const goTo = useCallback(
    (n: number) => {
      const next = Math.min(Math.max(n, 1), total);
      setPage(next);
      if (window.location.hash !== `#${next}`) {
        history.replaceState(null, "", `#${next}`);
      }
    },
    [total],
  );

  // 開いた直後と、URL の #番号 が手で変えられたとき
  useEffect(() => {
    const sync = () => setPage(pageFromHash(window.location.hash, total));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [total]);

  // キー操作。本文の iframe にはフォーカスが入らないので、どこをクリックしたあとでも効く
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(page + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(page - 1);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setNotesOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, page]);

  const current = slides[page - 1];
  const thumbScale = THUMB_WIDTH / SLIDE_WIDTH;

  return (
    <div className={styles.viewer}>
      <header className={styles.header}>
        <span className={styles.brand}>minori space</span>
        <span className={styles.deckTitle}>{title}</span>
      </header>

      <div className={styles.body}>
        <nav className={styles.sidebar} aria-label="スライドの一覧">
          <div className={styles.tabs} role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "toc"}
              className={styles.tab}
              onClick={() => setTab("toc")}
            >
              目次
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "thumbs"}
              className={styles.tab}
              onClick={() => setTab("thumbs")}
            >
              サムネイル
            </button>
          </div>

          {tab === "toc" ? (
            <ol className={styles.toc}>
              {slides.map((s) => (
                <li key={s.index}>
                  <button
                    type="button"
                    className={styles.tocItem}
                    aria-current={s.index === page ? "page" : undefined}
                    onClick={() => goTo(s.index)}
                  >
                    <span className={styles.tocNum}>{s.index}</span>
                    <span className={styles.tocTitle}>{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <ol className={styles.thumbs}>
              {slides.map((s) => (
                <li key={s.index}>
                  <button
                    type="button"
                    className={styles.thumbItem}
                    aria-current={s.index === page ? "page" : undefined}
                    aria-label={`${s.index}. ${s.title}`}
                    onClick={() => goTo(s.index)}
                  >
                    <span className={styles.thumbNum}>{s.index}</span>
                    <SlideFrame html={s.html} scale={thumbScale} title={s.title} loading="lazy" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </nav>

        <main className={styles.main}>
          <div className={styles.stage} ref={stageRef}>
            {current && scale > 0 && (
              <SlideFrame key={current.index} html={current.html} scale={scale} title={current.title} />
            )}
          </div>

          <div className={styles.controls}>
            <button
              type="button"
              className={styles.navButton}
              onClick={() => goTo(page - 1)}
              disabled={page <= 1}
              aria-label="前のスライド"
            >
              ←
            </button>
            <span className={styles.pageNum} aria-live="polite">
              {page} / {total}
            </span>
            <button
              type="button"
              className={styles.navButton}
              onClick={() => goTo(page + 1)}
              disabled={page >= total}
              aria-label="次のスライド"
            >
              →
            </button>
            <button
              type="button"
              className={styles.notesButton}
              aria-pressed={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}
            >
              台本 (N)
            </button>
          </div>

          {notesOpen && (
            <section className={styles.notes} aria-label="台本">
              {current?.notes ? (
                <p className={styles.notesText}>{current.notes}</p>
              ) : (
                <p className={styles.notesEmpty}>台本はありません</p>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
