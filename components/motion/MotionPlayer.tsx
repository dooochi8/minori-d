"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { playingTime } from "@/lib/canvas/motion";
import { renderCard, renderSlide } from "@/lib/canvas/render";
import type { El, SlideDoc, Theme } from "@/lib/canvas/schema";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { canvasLayer, paint } from "./canvas-layer";
import { useReducedMotion } from "./useReducedMotion";
import styles from "./motion.module.css";

const REST = 1.2;
const SLIDE_SIZE = { w: SLIDE_WIDTH, h: SLIDE_HEIGHT };
type Size = { w: number; h: number };

export function CardPlayer({ els, theme, size, playing }: { els: El[]; theme: Theme; size: Size; playing: boolean }) {
  const html = useMemo(() => renderCard(els, theme, size), [els, theme, size]);
  return <Player html={html} seconds={playingTime(els)} size={size} playing={playing} />;
}

export function SlidePlayer({ doc, theme, page, playing }: { doc: SlideDoc; theme: Theme; page?: number; playing: boolean }) {
  const html = useMemo(() => renderSlide(doc, theme, page), [doc, theme, page]);
  return <Player html={html} seconds={playingTime(doc.els)} size={SLIDE_SIZE} playing={playing} />;
}

function Player({ html, seconds, size, playing }: { html: string; seconds: number; size: Size; playing: boolean }) {
  const frame = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0);
  const [seen, setSeen] = useState(false);
  const reduced = useReducedMotion();
  const moving = playing && seen && !reduced;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / size.w));
    const io = new IntersectionObserver((entries) => setSeen(entries.at(-1)?.isIntersecting ?? false));
    ro.observe(el);
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, [size.w]);

  useEffect(() => {
    if (!host.current) return;
    const layer = canvasLayer(host.current);
    paint(layer, html, moving);
    if (!moving) return;
    const timer = window.setInterval(() => paint(layer, html, true), (seconds + REST) * 1000);
    return () => window.clearInterval(timer);
  }, [html, moving, seconds]);

  return (
    <span ref={frame} className={styles.frame} style={{ aspectRatio: `${size.w} / ${size.h}` }} aria-hidden="true">
      <span ref={host} className={styles.host} style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} />
    </span>
  );
}
