"use client";

import { useCallback, useRef, useState } from "react";

export type SlideContent = { index: number; title: string; html: string; notes: string | null };

/**
 * スライドの本文をページ単位で取ってきて覚えておく。
 * 全ページの本文を一度には取らない（いまのページ・次のページ・見えているサムネイルだけ）。
 */
export function useSlideStore(deckId: string, options: { notes?: boolean } = {}) {
  const withNotes = options.notes !== false;
  const [store, setStore] = useState<Record<number, SlideContent>>({});
  const requested = useRef(new Set<number>());

  const ensure = useCallback(
    (index: number) => {
      if (requested.current.has(index)) return;
      requested.current.add(index);
      const url = `/api/decks/${encodeURIComponent(deckId)}/slides/${index}${withNotes ? "" : "?notes=0"}`;
      fetch(url, { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<SlideContent>) : null))
        .then((data) => {
          if (data) setStore((s) => ({ ...s, [index]: data }));
          else requested.current.delete(index);
        })
        .catch(() => requested.current.delete(index));
    },
    [deckId, withNotes],
  );

  return { store, ensure };
}
