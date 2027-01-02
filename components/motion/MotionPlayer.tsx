"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { playingTime } from "@/lib/canvas/motion";
import { renderCard } from "@/lib/canvas/render";
import type { El, Theme } from "@/lib/canvas/schema";
import { canvasLayer, paint } from "./canvas-layer";
import { useReducedMotion } from "./useReducedMotion";
import styles from "./motion.module.css";

const REST = 1.2;

export function MotionPlayer({ els, theme, size, playing }: {
  els: El[];
  theme: Theme;
  size: { w: number; h: number };
  playing: boolean;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0);
  const [seen, setSeen] = useState(false);
  const reduced = useReducedMotion();
  const html = useMemo(() => renderCard(els, theme, size), [els, theme, size]);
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
    const timer = window.setInterval(() => paint(layer, html, true), (playingTime(els) + REST) * 1000);
    return () => window.clearInterval(timer);
  }, [els, html, moving]);

  return (
    <span ref={frame} className={styles.frame} style={{ aspectRatio: `${size.w} / ${size.h}` }} aria-hidden="true">
      <span ref={host} className={styles.host} style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} />
    </span>
  );
}
