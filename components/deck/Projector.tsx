"use client";

import { useCallback, useEffect, useState } from "react";
import { SlideFrame } from "./SlideFrame";
import { useSlideStore } from "./useSlideStore";
import {
  isPlainKey,
  pageFromHash,
  useAnimationsSetting,
  useFitScale,
  useLocationSearch,
  usePresentChannel,
} from "./hooks";
import styles from "./deck.module.css";

type Props = {
  deckId: string;
  outline: { index: number; title: string }[];
};

/**
 * 投影用の画面。スライドだけを出し、台本や操作の部品は出さない。
 * 手元（発表者ツール）と同じ資料・同じ発表 ID のウィンドウとだけページをそろえる。
 */
export function Projector({ deckId, outline }: Props) {
  const total = outline.length;
  // 投影用の画面には台本を取ってこない
  const { store, ensure } = useSlideStore(deckId, { notes: false });
  const [page, setPage] = useState(1);
  const search = useLocationSearch();
  const params = new URLSearchParams(search);
  const sessionId = params.get("deck") === deckId ? params.get("session") : null;
  const [animate] = useAnimationsSetting();
  const [stageRef, scale] = useFitScale();

  const show = useCallback(
    (n: number) => {
      const next = Math.min(Math.max(n, 1), total);
      setPage(next);
      if (window.location.hash !== `#${next}`)
        history.replaceState(null, "", `${window.location.search}#${next}`);
      return next;
    },
    [total],
  );

  const post = usePresentChannel(deckId, sessionId, (msg) => {
    if (msg.type === "page") show(msg.page);
  });

  // 開いた直後：URL の #番号 を読む（そのあと手元に聞いて合わせる）
  useEffect(() => {
    const sync = () => setPage(pageFromHash(window.location.hash, total));
    sync();
  }, [total]);

  // チャンネルにつながったら、手元にいまのページを聞く（開き直したときも合わせる）
  useEffect(() => {
    if (sessionId) post({ type: "hello" });
  }, [sessionId, post]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainKey(e)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const next = show(page + (e.key === "ArrowRight" ? 1 : -1));
        post({ type: "page", page: next });
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [page, post, show]);

  useEffect(() => {
    ensure(page);
    if (page < total) ensure(page + 1);
  }, [page, total, ensure]);

  const current = outline[page - 1] ? { ...outline[page - 1], ...store[page] } : undefined;

  return (
    <div className={styles.projector} data-testid="projector" data-page={page}>
      <div className={styles.projectorStage} ref={stageRef}>
        {current?.html !== undefined && scale > 0 && (
          <SlideFrame
            key={`${current.index}-${animate ? "a" : "s"}`}
            html={current.html}
            scale={scale}
            title={current.title}
            animate={animate}
          />
        )}
      </div>
    </div>
  );
}
