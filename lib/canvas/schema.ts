/**
 * 画面で作るスライドのデータの形。JSON が正本で、HTML はいつも render.ts が作る。
 * 座標はスライド全体（1280×720）の左上が 0, 0。
 * 画面から届いたものは、保存の前にサーバーでこの形かを確かめる。
 */
import { z } from "zod";
import { ICON_NAMES } from "./icons";
import { MOTION_KEYS } from "./motion";

export const MAX_CANVAS_SLIDES = 100;
export const MAX_ELEMENTS = 200;
/** 1 枚の JSON の大きさ（埋め込みの画像を含む） */
export const MAX_SLIDE_BYTES = 2.5 * 1024 * 1024;
/** 型の JSON の大きさ（ロゴと背景の画像を含む） */
export const MAX_THEME_BYTES = 1.5 * 1024 * 1024;
/** 1 回に送る大きさ。Vercel の関数は 4.5 MB までしか受けられない */
export const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

export const COLOR_TOKENS = [
  "bg", "surface", "soft", "ink", "muted", "line", "accent", "onAccent", "accent2", "accent3",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** 型の色の名前か、#rrggbb。名前で持つと、型を替えたときに色も替わる */
const color = z.union([z.enum(COLOR_TOKENS), hex]);
const imageSrc = z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
export const COORD = { min: -3000, max: 4000 };
export const MAX_SIZE = 4000;
export const FONT = { min: 6, words: 400, ring: 200, data: 100 };
export const MAX_RADIUS = 400;
export const MOTION_TIME = { min: 0.1, max: 15 };
export const MAX_OFFSET = 1500;
export const TABLE = { rows: 30, columns: 12 };
export const MAX_TEXT = 5000;
/** 動き出すまでの待ち時間の上限（秒） */
export const MAX_DELAY = 30;
const coord = z.number().min(COORD.min).max(COORD.max);
const size = z.number().min(0).max(MAX_SIZE);
const flag = z.literal(true).optional();

export const animSchema = z.object({
  k: z.enum(MOTION_KEYS),
  /** スライドを開いてから動き出すまでの秒数 */
  d: z.number().min(0).max(MAX_DELAY),
  /** 長さの秒数 */
  t: z.number().min(MOTION_TIME.min).max(MOTION_TIME.max),
  /** move の出発点（いまの位置からのずれ） */
  fx: z.number().min(-MAX_OFFSET).max(MAX_OFFSET).optional(),
  fy: z.number().min(-MAX_OFFSET).max(MAX_OFFSET).optional(),
});

const base = {
  id,
  x: coord,
  y: coord,
  w: size,
  h: size,
  rot: z.number().min(-360).max(360).optional(),
  op: z.number().min(0).max(1).optional(),
  an: animSchema.optional(),
  /** 同じ値の部品は、1 つのまとまりとして選び、動かす */
  g: id.optional(),
  /** 型を替えたときに、型の見出し・本文の場所へ合わせる部品 */
  role: z.enum(["title", "subtitle"]).optional(),
};
const typo = {
  s: z.string().max(MAX_TEXT),
  fs: z.number().min(FONT.min).max(FONT.words),
  c: color,
  b: flag,
  al: z.enum(["left", "center", "right"]).optional(),
  va: z.enum(["top", "middle", "bottom"]).optional(),
  font: z.enum(["heading", "body"]).optional(),
};
const cell = z.string().max(500);

const textEl = z.object({ ...base, ...typo, t: z.literal("text"), list: flag });
const shapeEl = z.object({
  ...base,
  ...typo,
  t: z.literal("shape"),
  shape: z.enum(["rect", "ellipse", "arrow"]),
  fill: color.nullable(),
  stroke: color.optional(),
  r: z.number().min(0).max(MAX_RADIUS).optional(),
  sh: flag,
});
const imageEl = z.object({
  ...base,
  t: z.literal("image"),
  src: imageSrc,
  alt: z.string().max(300).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
  r: z.number().min(0).max(MAX_RADIUS).optional(),
});
const iconEl = z.object({ ...base, t: z.literal("icon"), n: z.enum(ICON_NAMES), c: color });
const tableEl = z.object({
  ...base,
  t: z.literal("table"),
  rows: z.array(z.array(cell).min(1).max(TABLE.columns)).min(1).max(TABLE.rows),
  fs: z.number().min(FONT.min).max(FONT.data),
  c: color,
});
const ringEl = z.object({
  ...base,
  t: z.literal("ring"),
  p: z.number().min(0).max(100),
  fs: z.number().min(FONT.min).max(FONT.ring),
  c: color,
});
export const chartData = z.object({
  rows: z.array(z.object({ l: z.string().max(60), v: z.number().min(0).max(1e12) })).min(1).max(24),
  unit: z.string().max(10),
});
const chartEl = z.object({
  ...base,
  t: z.literal("chart"),
  kind: z.enum(["bar", "hbar", "line"]),
  ...chartData.shape,
  fs: z.number().min(FONT.min).max(FONT.data),
  c: color,
});

export const elementSchema = z.discriminatedUnion("t", [textEl, shapeEl, imageEl, iconEl, tableEl, ringEl, chartEl]);

export const MASTER_KEYS = ["cover", "section", "content"] as const;
export type MasterKey = (typeof MASTER_KEYS)[number];

export const slideSchema = z.object({
  id,
  master: z.enum(MASTER_KEYS),
  /** 型の背景の代わりに使う色 */
  bg: color.optional(),
  notes: z.string().max(20000),
  els: z.array(elementSchema).max(MAX_ELEMENTS),
}).refine((s) => new Set(s.els.map((e) => e.id)).size === s.els.length, { message: "部品の id が重なっている" });

const slotSchema = z.object({
  x: coord,
  y: coord,
  w: size,
  h: size,
  fs: z.number().min(6).max(400),
  c: color,
  b: flag,
  al: z.enum(["left", "center", "right"]).optional(),
  va: z.enum(["top", "middle", "bottom"]).optional(),
});

const masterSchema = z.object({
  bg: color,
  image: imageSrc.optional(),
  /** 型にいつも出る飾り（帯・線・画像） */
  deco: z.array(z.discriminatedUnion("t", [shapeEl, imageEl])).max(40),
  title: slotSchema,
  /** 表紙と章の扉では一言、中のページでは本文を置く範囲 */
  body: slotSchema,
  logo: z.boolean(),
  page: z.boolean(),
});

/** 日本語・英数字・空白と、書体の名前に出る記号だけ。CSS の外に抜ける文字は通さない */
export const fontName = z.string().trim().regex(/^[\p{L}\p{N}\p{M} ._-]{1,60}$/u);

export const themeSchema = z.object({
  name: z.string().trim().min(1).max(60),
  colors: z.object(
    Object.fromEntries(COLOR_TOKENS.map((k) => [k, hex])) as Record<ColorToken, typeof hex>,
  ),
  fonts: z.object({ heading: fontName, body: fontName }),
  logo: z.object({ src: imageSrc, x: coord, y: coord, w: size, h: size }).nullable(),
  masters: z.object({ cover: masterSchema, section: masterSchema, content: masterSchema }),
});

export type Color = z.infer<typeof color>;
export type Anim = z.infer<typeof animSchema>;
export type El = z.infer<typeof elementSchema>;
export type ElOf<T extends El["t"]> = Extract<El, { t: T }>;
export type SlideDoc = z.infer<typeof slideSchema>;
export type Slot = z.infer<typeof slotSchema>;
export type Master = z.infer<typeof masterSchema>;
export type Theme = z.infer<typeof themeSchema>;

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** 場所・大きさ・文字の長さを、保存できる範囲に収める。収まっている部品は、同じものをそのまま返す */
export function withinLimits(doc: SlideDoc): SlideDoc {
  let changed = false;
  const els = doc.els.map((e) => {
    const next = {
      ...e,
      x: clamp(e.x, COORD.min, COORD.max),
      y: clamp(e.y, COORD.min, COORD.max),
      w: clamp(e.w, 0, MAX_SIZE),
      h: clamp(e.h, 0, MAX_SIZE),
    };
    if ("s" in next) next.s = next.s.slice(0, MAX_TEXT);
    if (next.x === e.x && next.y === e.y && next.w === e.w && next.h === e.h && (!("s" in e) || !("s" in next) || next.s === e.s)) return e;
    changed = true;
    return next;
  });
  return changed ? { ...doc, els } : doc;
}

export function newId(prefix = "e"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}${[...bytes].map((b) => (b % 36).toString(36)).join("")}${Date.now().toString(36).slice(-4)}`;
}
