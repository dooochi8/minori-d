import type { El, ElOf } from "./schema";

export const LINE_HEIGHT = { body: 1.5, big: 1.3 };
export const LIST = { indent: 1.15, gap: 0.45 };
export const SAID = { x: 20, y: 12, beforeArrowHead: 36 };
export const ARROW_HEAD = 28;
export function arrowClip({ right = "100%", top = "0%", tip = "50%" } = {}): string {
  const neck = `calc(${right} - ${ARROW_HEAD}px)`;
  return `polygon(0 ${top},${neck} ${top},${right} ${tip},${neck} 100%,0 100%)`;
}
export const MARK_STRENGTH = 42;
export const RING = { size: 100, radius: 43, stroke: 11 };
export const ICON = { size: 24, stroke: 1.8 };
export const CELL = { x: 0.8, y: 0.5 };
export const PAGE_NUMBER = { right: 40, bottom: 24, fs: 16 };

export const isLightFill = (fill: ElOf<"shape">["fill"]) => !fill || ["surface", "soft", "bg"].includes(fill);

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "grapheme" }) : null;
export const letters = (s: string): string[] =>
  segmenter ? [...segmenter.segment(s)].map((x) => x.segment) : Array.from(s);
export const letterCount = (el: El): number => ("s" in el ? Math.max(letters(el.s.replace(/\*\*|\n/g, "")).length, 1) : 1);

const NUMBER = /\d[\d,]*(?:\.\d+)?/;
const FIGURE = /^(?!第|[A-Za-z(（])\D{0,3}\d[\d,.]*\D{0,4}$/;
export const isBigFigure = ({ s, fs }: { s: string; fs: number }): boolean => fs >= 36 && FIGURE.test(s.replaceAll("**", "").trim());
const MAX_DIGITS = 15;

export function rollingNumber(el: ElOf<"text"> | ElOf<"shape">, s: string): { index: number; sample: string } | null {
  if (el.an?.k !== "count" && el.an?.k !== "slot") return null;
  const found = NUMBER.exec(s);
  return found && found[0].replace(/\D/g, "").length <= MAX_DIGITS ? { index: found.index, sample: found[0] } : null;
}

export const compact = (v: number) => (Number.isInteger(v) ? v.toLocaleString("en-US") : String(Math.round(v * 100) / 100));

export function acrossFrame({ w, h, fs, rows }: ElOf<"chart">) {
  const step = h / rows.length;
  return {
    left: Math.min(w * 0.32, Math.max(...rows.map((r) => letters(r.l).length)) * fs + 20),
    right: fs * 5,
    step,
    thick: Math.min(step * 0.62, 64),
  };
}

export function uprightFrame({ w, h, fs, rows }: ElOf<"chart">) {
  const step = w / rows.length;
  return { top: fs * 1.8, bottom: h - fs * 1.9, step, thick: Math.min(step * 0.56, 110) };
}
