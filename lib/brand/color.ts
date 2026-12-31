/** 会社の色から、型の 10 色を組む。読みにくい組み合わせは、ここで直す */
import type { ColorToken, Theme } from "@/lib/canvas/schema";

export type Rgb = [number, number, number];
export const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const toHex = (c: Rgb): string => `#${c.map((n) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
};

export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((n) => {
    const c = n / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((n) => n / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function fromHsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex([f(0), f(8), f(4)]);
}

/** 色みの強さ（0〜1）。白・黒・灰色は 0 に近い */
export function vivid(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}
export const distance = (a: string, b: string): number => {
  const [x, y] = [toRgb(a), toRgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/** 近い色をまとめて、先に来たものを残す */
export function distinct(colors: string[], min = 40): string[] {
  const out: string[] = [];
  for (const c of colors) if (out.every((o) => distance(o, c) >= min)) out.push(c);
  return out;
}

/** 背景の上で読める濃さになるまで、文字の色を白か黒へ寄せる */
export function readable(color: string, bg: string, ratio: number): string {
  const to = luminance(bg) > 0.18 ? "#000000" : "#FFFFFF";
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(color, to, t);
    if (contrast(c, bg) >= ratio) return c;
  }
  return to;
}

/** 主役の色の上に置く文字。白が読めれば白、だめなら濃い色 */
export const onColor = (accent: string): string => (contrast("#FFFFFF", accent) >= 3 ? "#FFFFFF" : "#1A1A1A");

/** 背景・文字・主役の色から決まる、残りの色 */
export function derive(bg: string, ink: string, accent: string): Pick<Record<ColorToken, string>, "surface" | "soft" | "muted" | "line" | "onAccent"> {
  const dark = luminance(bg) < 0.18;
  return {
    surface: dark ? mix(bg, "#FFFFFF", 0.09) : "#FFFFFF",
    soft: mix(bg, accent, dark ? 0.24 : 0.12),
    muted: readable(mix(ink, bg, 0.38), bg, 4.5),
    line: mix(bg, ink, 0.16),
    onAccent: onColor(accent),
  };
}

export function buildColors(input: { bg: string; ink: string; accents: string[] }): Record<ColorToken, string> {
  const { bg } = input;
  const ink = readable(input.ink, bg, 7);
  // 主役は、背景から見分けがつく色。なければ文字の色を使う
  const picks = distinct(input.accents.filter((c) => distance(c, bg) > 40));
  const accent = picks.find((c) => contrast(c, bg) >= 2.2) ?? picks[0] ?? ink;
  const rest = picks.filter((c) => c !== accent);
  return {
    bg, ink, accent, ...derive(bg, ink, accent),
    accent2: rest[0] ?? mix(accent, bg, 0.45),
    accent3: rest[1] ?? mix(accent, ink, 0.45),
  };
}

/** 決まった色と同じ値を、型の色の名前に置きかえる。あとで色を直したとき、飾りや見出しも一緒に替わる */
export function tokenize(theme: Theme): Theme {
  const { colors } = theme;
  const find = (order: ColorToken[]) => (c: string) => (c.startsWith("#") && order.find((k) => distance(colors[k], c) < 6)) || c;
  const text = find(["ink", "accent", "muted", "onAccent", "accent2", "accent3"]);
  const fill = find(["accent", "accent2", "accent3", "bg", "ink", "soft", "line"]);
  const masters = Object.fromEntries(
    Object.entries(theme.masters).map(([key, m]) => [key, {
      ...m,
      bg: fill(m.bg),
      title: { ...m.title, c: key === "content" && m.title.c === m.body.c ? "ink" : text(m.title.c) },
      // 中のページの本文の色は、文字の色のもと。読みやすく直した分だけずれるので、値を比べずに名前にする
      body: { ...m.body, c: key === "content" ? "ink" : text(m.body.c) },
      deco: m.deco.map((d) => (d.t === "shape" ? { ...d, c: text(d.c), fill: d.fill && fill(d.fill), stroke: d.stroke && fill(d.stroke) } : d)),
    }]),
  );
  return { ...theme, masters: masters as Theme["masters"] };
}
