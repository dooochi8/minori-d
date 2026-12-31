"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildSlide, type LayoutKey } from "@/lib/canvas/layouts";
import { renderSlide } from "@/lib/canvas/render";
import type { SlideDoc, Theme } from "@/lib/canvas/schema";
import { SLIDE_WIDTH } from "@/lib/deck/types";
import { SlideFrame } from "./SlideFrame";

/** 置いた場所の幅に合わせて、1 枚を縮めて出す（16:9） */
export function FitSlide({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ aspectRatio: "16 / 9", overflow: "hidden" }}>
      {width > 0 && <SlideFrame html={html} scale={width / SLIDE_WIDTH} title={title} loading="lazy" />}
    </div>
  );
}

export function DocThumb({ doc, theme, page }: { doc: SlideDoc; theme: Theme; page?: number }) {
  const html = useMemo(() => renderSlide(doc, theme, page), [doc, theme, page]);
  return <FitSlide html={html} title="スライドの見本" />;
}

/** 型の見本（表紙・章の扉・中のページ） */
export function ThemeThumb({ theme, layout = "cover" }: { theme: Theme; layout?: LayoutKey }) {
  const doc = useMemo(() => buildSlide(layout, theme), [layout, theme]);
  return <DocThumb doc={doc} theme={theme} page={3} />;
}

/** 資料の 1 枚目。見えてから取ってくる */
export function DeckThumb({ deckId, title }: { deckId: string; title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const controller = new AbortController();
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      fetch(`/api/decks/${encodeURIComponent(deckId)}/slides/1?notes=0`, { cache: "no-store", signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => data && setHtml(data.html))
        .catch(() => {}); // 見本が出ないだけなので、一覧はそのまま使える
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => {
      controller.abort();
      io.disconnect();
    };
  }, [deckId]);
  return <div ref={ref}>{html !== null && <FitSlide html={html} title={title} />}</div>;
}
