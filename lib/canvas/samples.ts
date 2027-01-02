import { icon, shape, text } from "./layouts";
import { defaultLength, type MotionKey } from "./motion";
import type { Anim, Color, El } from "./schema";

export const SAMPLE_SIZE = { w: 320, h: 180 };
const START = 0.3;

const withMotion = <T extends El>(el: T, k: MotionKey, d = START, more: Partial<Anim> = {}): T => ({ ...el, an: { k, d, t: defaultLength(k, el), ...more } });

const middle = (w: number, h: number) => ({ x: (SAMPLE_SIZE.w - w) / 2, y: (SAMPLE_SIZE.h - h) / 2, w, h });
const words = (s: string, fs = 44) => text(s, middle(300, 72), { fs, b: true, al: "center", va: "middle", font: "heading" });
const plate = (s = "見出し") => shape(s, middle(184, 92), { fill: "accent", c: "onAccent", b: true, fs: 34, r: 20 });
const cards = (fill: Color = "surface") => [0, 1, 2].map((i) => shape(String(i + 1), { x: 22 + i * 96, y: 46, w: 84, h: 88 }, { fill, b: true, fs: 34, r: 16, sh: true }));
const button = () => shape("送る", middle(150, 64), { fill: "accent", c: "onAccent", b: true, fs: 28, r: 32 });

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#bfe0ea"/><circle cx="232" cy="52" r="24" fill="#ffe08a"/><path d="M0 130L78 58l62 62 44-36 136 96H0z" fill="#7fa68b"/><path d="M0 152q90-34 170-8t150-10v46H0z" fill="#4f7c62"/></svg>',
)}`;

const SAMPLES: Partial<Record<MotionKey, () => El[]>> = {
  up: () => cards().map((card, i) => withMotion(card, "up", START + i * 0.25)),
  wipe: () => [withMotion(shape("次の段階へ", middle(252, 76), { shape: "arrow", fill: "accent", c: "onAccent", b: true, fs: 30, r: 0 }), "wipe")],
  rise: () => [withMotion(words("タイトル", 56), "rise")],
  type: () => [withMotion(words("文字を打つ"), "type", START, { t: 1.2 })],
  chars: () => [withMotion(words("ひとつずつ"), "chars")],
  mark: () => [withMotion(words("**大事な所**", 50), "mark")],
  count: () => [withMotion(words("1,200人", 58), "count")],
  slot: () => [withMotion(words("365日", 62), "slot")],
  draw: () => [
    withMotion({ id: "chart", t: "chart", kind: "line", x: 16, y: 14, w: 288, h: 156, fs: 20, c: "accent", unit: "", rows: [{ l: "4月", v: 20 }, { l: "5月", v: 34 }, { l: "6月", v: 62 }] }, "draw"),
  ],
  ken: () => [withMotion({ id: "photo", t: "image", src: PHOTO, x: 20, y: 14, w: 280, h: 152, r: 16 }, "ken")],
  spot: () => cards("accent").map((card, i) => withMotion({ ...card, c: "onAccent" }, "spot", START + i * 0.9, { t: 0.9 })),
  hold: () => [withMotion(shape("考え中…", middle(216, 76), { fill: "soft", fs: 30, r: 38 }), "hold")],
  move: () => [button(), withMotion(icon("cursor", { x: 190, y: 96, w: 50, h: 50 }, "ink"), "move", START, { fx: 90, fy: 70 })],
  ripple: () => [
    button(),
    withMotion(shape("", { x: 130, y: 24, w: 132, h: 132 }, { shape: "ellipse", fill: null, stroke: "accent" }), "ripple", 0.7),
    icon("cursor", { x: 190, y: 84, w: 50, h: 50 }, "ink"),
  ],
};

export const motionSample = (kind: MotionKey): El[] => SAMPLES[kind]?.() ?? [withMotion(plate(), kind)];
