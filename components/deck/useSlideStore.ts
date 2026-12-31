"use client";

import { useCallback, useRef, useState } from "react";
import type { Slide } from "@/lib/deck/types";

/**
 * スライドの本文をページ単位で取ってきて覚えておく。
 * 全ページの本文を一度には取らない（いまのページ・次のページ・見えているサムネイルだけ）。
 */
export function useSlideStore(deckId: string, options: { notes?: boolean; endpoint?: string } = {}) {
  const endpoint = options.endpoint ?? `/api/decks/${encodeURIComponent(deckId)}/slides`;
  const withNotes = options.notes !== false;
  const [store, setStore] = useState<Record<number, Slide>>({});
  /** 取れなかったページ。もう一度 ensure を呼ぶと取り直す */
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());
  const requested = useRef(new Set<number>());

  const ensure = useCallback(
    (index: number) => {
      if (requested.current.has(index)) return;
      requested.current.add(index);
      const mark = (bad: boolean) =>
        setFailed((s) => {
          if (s.has(index) === bad) return s;
          const next = new Set(s);
          if (bad) next.add(index);
          else next.delete(index);
          return next;
        });
      mark(false);
      const url = `${endpoint}/${index}${withNotes ? "" : "?notes=0"}`;
      fetch(url, { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<Slide>) : null))
        .then((data) => {
          if (data) setStore((s) => ({ ...s, [index]: data }));
          else throw new Error(`スライド ${index} を読めない`);
        })
        .catch(() => {
          requested.current.delete(index);
          mark(true);
        });
    },
    [endpoint, withNotes],
  );

  const forgetFailures = useCallback(() => setFailed(new Set()), []);

  return { store, failed, ensure, forgetFailures };
}
