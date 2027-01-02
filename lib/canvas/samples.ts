import { icon, shape, text } from "./layouts";
import { defaultLength, type MotionKey } from "./motion";
import type { Anim, Color, El } from "./schema";

export const SAMPLE_SIZE = { w: 320, h: 180 };
const START = 0.3;

const withMotion = <T extends El>(el: T, k: MotionKey, an: Partial<Anim> = {}): T => ({ ...el, an: { k, d: START, t: defaultLength(k, el), ...an } });

const middle = (w: number, h: number) => ({ x: (SAMPLE_SIZE.w - w) / 2, y: (SAMPLE_SIZE.h - h) / 2, w, h });
const words = (s: string, fs = 44) => text(s, middle(300, 72), { fs, b: true, al: "center", va: "middle", font: "heading" });
const plate = (s = "見出し") => shape(s, middle(184, 92), { fill: "accent", c: "onAccent", b: true, fs: 34, r: 20 });
const cards = (fill: Color = "surface") => [0, 1, 2].map((i) => shape(String(i + 1), { x: 22 + i * 96, y: 46, w: 84, h: 88 }, { fill, b: true, fs: 34, r: 16, sh: true }));
const button = () => shape("送る", middle(150, 64), { fill: "accent", c: "onAccent", b: true, fs: 28, r: 32 });

const PHOTO = "data:image/webp;base64,UklGRlwDAABXRUJQVlA4IFADAADwJgCdASpAAbQAPrVap02pJaOiJtoImSAWiWdu4XKQ/p3a93iHQBt/efM01WnhwfMa6rPwU//wUrcwDvN/cspq1+5ZTVr9yujXz+7gi3MA7zf3FDrcesWmSwcWCLaiJn8k4MQd5Y52OIc+buAEb4wRCWYNN5H+CRq8NEhIAO2C7AFUwo6meugA6x9H8hOUoxIUcf5YCoUu44bnCxv3XXdZ7WpLYW5WZgDYxhvwXakNM+cmF4GjLQ/uj5U+rxmZo8ktZmjX5z7mAEuh8L/enbbfNunJXuyQQhJKbSk2ghcUdKfXjChuPr/Xd11qW+jI+p1jqSOefN0U/hNK7Fx8vXvBBgrJh/9vRuzD/i0cUjfKcKKCObzgOVZRGnkG2LQ4EToPZSBcuCjcnrrD3AN/cspq2CDSC/cwDvN/cspq1+4oAAD+/bh/B9kS4tyYQ5kgCHAwB6LC2Xy8iV6sk6cNjbCwwn62Z2gj/Jfzl7sy2nzBuqu7qjzBKA4C5EuBHikXI5RpzknP+R/BXiy6vDqPzzt5h5P9/6eZf31f/7chmUoGa70kn2Jsab4AFwIFDkrELdW2OXPZAMzoex/5xR7v9Wz0jFub+3VJb37UpW7Q9i30lYyo96tKeH5Mr1t9PytGMzvMmF3kJ7CU+rMuC6BxCJ3kwfcGmbz/v8TeoEUwEowaosiZHbHH8VOg6rzL/G9ANk6Vn7LT7/Hj7saMTteF3QlNZmkhFVo8HfZEmNQy0MjrAHDgjzuZf6AGfiSroAoe1oSy9mGfVz04orfK+KxtZEeOC5j2g8YWFVKxle7Uj/KmWCHoSZ73RCaZjqVe+KPohtca0+qmRZAdCVOXTEs+49kzmuwufa+mUGsp2GFggmC7IzHoOLYdgB0KAHnCkHfolwZ1SUYze2NIiVkHflLud6UNAcQHbl9Hb8o5DEsJ87KP9tB9/h7P40O0guOZUS2mE3WF5c+uCro9ZsTgExGhRepRSL1z8R3nn+YqtoPySBT93ZyvscCirl2pQhixN3M402XrHDc76RIcdqP1e4IheakvVXRC+3qYwPwPUxVckBwyKXg77YhVky1/Ika/h/be4AjXesWewmMqJtB6Q5TBm7OGjOkN2aQvZumZ0oAAAAAAAA==";

const SAMPLES: Partial<Record<MotionKey, () => El[]>> = {
  up: () => cards().map((card, i) => withMotion(card, "up", { d: START + i * 0.25 })),
  wipe: () => [withMotion(shape("次の段階へ", middle(252, 76), { shape: "arrow", fill: "accent", c: "onAccent", b: true, fs: 30, r: 0 }), "wipe")],
  rise: () => [withMotion(words("タイトル", 56), "rise")],
  type: () => [withMotion(words("文字を打つ"), "type", { t: 1.2 })],
  chars: () => [withMotion(words("ひとつずつ"), "chars")],
  mark: () => [withMotion(words("**大事な所**", 50), "mark")],
  count: () => [withMotion(words("1,200人", 58), "count")],
  slot: () => [withMotion(words("365日", 62), "slot")],
  draw: () => [
    withMotion({ id: "chart", t: "chart", kind: "line", x: 16, y: 14, w: 288, h: 156, fs: 20, c: "accent", unit: "", rows: [{ l: "4月", v: 20 }, { l: "5月", v: 34 }, { l: "6月", v: 62 }] }, "draw"),
  ],
  ken: () => [withMotion({ id: "photo", t: "image", src: PHOTO, x: 20, y: 14, w: 280, h: 152, r: 16 }, "ken")],
  spot: () => cards("accent").map((card, i) => withMotion({ ...card, c: "onAccent" }, "spot", { d: START + i * 0.9, t: 0.9 })),
  hold: () => [withMotion(shape("考え中…", middle(216, 76), { fill: "soft", fs: 30, r: 38 }), "hold")],
  move: () => [button(), withMotion(icon("cursor", { x: 190, y: 96, w: 50, h: 50 }, "ink"), "move", { fx: 90, fy: 70 })],
  ripple: () => [
    button(),
    withMotion(shape("", { x: 130, y: 24, w: 132, h: 132 }, { shape: "ellipse", fill: null, stroke: "accent" }), "ripple", { d: 0.7 }),
    icon("cursor", { x: 190, y: 84, w: 50, h: 50 }, "ink"),
  ],
};

export const motionSample = (kind: MotionKey): El[] => SAMPLES[kind]?.() ?? [withMotion(plate(), kind)];
