"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CANVAS_CSS } from "@/lib/canvas/css";
import styles from "./motion.module.css";

const REST = 1.2;
const EASED = "(prefers-reduced-motion: reduce)";

function watchEased(listener: () => void) {
  const query = window.matchMedia(EASED);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export const useReducedMotion = (): boolean => useSyncExternalStore(watchEased, () => window.matchMedia(EASED).matches, () => false);

let sheet: CSSStyleSheet | undefined;
function canvasSheet(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CANVAS_CSS);
  }
  return sheet;
}

export function MotionPlayer({ html, seconds, size, playing }: {
  html: string;
  seconds: number;
  size: { w: number; h: number };
  playing: boolean;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0);
  const reduced = useReducedMotion();
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / size.w));
    const io = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting));
    ro.observe(el);
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, [size.w]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [canvasSheet()];
    const layer = document.createElement("div");
    root.replaceChildren(layer);
    const moving = playing && seen && !reduced;
    layer.className = moving ? "dd-animate" : "cv-edit";
    layer.innerHTML = html;
    if (!moving) return;
    const timer = window.setInterval(() => {
      layer.innerHTML = html;
    }, (seconds + REST) * 1000);
    return () => window.clearInterval(timer);
  }, [html, playing, reduced, seconds, seen]);

  return (
    <span ref={frame} className={styles.frame} style={{ aspectRatio: `${size.w} / ${size.h}` }} aria-hidden="true">
      <span ref={host} className={styles.host} style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} />
    </span>
  );
}
