import { Gunzip } from "fflate";
import { z } from "zod";
import { mix, toHex } from "@/lib/brand/color";
import { clamp } from "@/lib/brand/draft";
import { ICON_NAMES } from "@/lib/canvas/icons";
import { defaultLength, MOTION_KEYS, motionFits } from "@/lib/canvas/motion";
import {
  chartData, COORD, elementSchema, FONT, MAX_CANVAS_SLIDES, MAX_DELAY, MAX_ELEMENTS, MAX_OFFSET, MAX_RADIUS, MAX_SIZE, MAX_SLIDE_BYTES, MOTION_TIME,
  newId, slideSchema, TABLE, type Anim, type El, type MasterKey, type SlideDoc,
} from "@/lib/canvas/schema";

export class MotionDeckError extends Error {
  override name = "MotionDeckError";
}

export type Change = { page: number; what: string };
export type MotionDeck = { title: string; slides: SlideDoc[]; changes: Change[] };
export type PictureSize = "normal" | "small";
export type EmbedPicture = (dataUrl: string, size: PictureSize) => Promise<string | null>;

export const MAX_DECK_BYTES = 40 * 1024 * 1024;
export const SOURCE_FRAME = { x: 96, y: 64, w: 1120, h: 604 };
const GUNZIP_STEP = 64 * 1024;
const TEXT_FS = 24;
const MASTERS = new Map<string | undefined, MasterKey>([["cover", "cover"], ["wave", "section"]]);

const maybe = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const loose = z.unknown().optional();
const textOrNumber = z.union([z.string(), z.number()]).transform(String);
const rawAnim = z.object({ k: z.string(), d: maybe(z.number()), t: maybe(z.number()), fx: maybe(z.number()), fy: maybe(z.number()) });
const rawElement = z.object({
  t: z.string(),
  x: z.number(), y: z.number(), w: z.number(), h: z.number(),
  s: maybe(textOrNumber), fs: maybe(z.number()), c: maybe(z.string()), bg: maybe(z.string()),
  al: maybe(z.enum(["left", "center", "right"])),
  b: loose, ln: loose, sh: loose, fit: loose, rows: loose,
  r: maybe(z.number()), op: maybe(z.number()), p: maybe(z.number()),
  g: maybe(textOrNumber), n: maybe(z.string()), src: maybe(z.string()),
  an: maybe(rawAnim),
});
type RawElement = z.infer<typeof rawElement>;
const rawSlide = z.object({ els: z.array(z.unknown()), note: z.string().catch(""), bg: maybe(z.string()) });
const rawDeck = z.object({ name: maybe(z.string()), body: loose, bz: maybe(z.string()) });

const UNKNOWN_SHAPE = "このファイルは、動きつきスライドの JSON ではないようです。";

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new MotionDeckError("JSON として読めませんでした。ファイルが途中で切れていないか、確かめてください。");
  }
}

function unpack(base64: string): string {
  const parts: Uint8Array[] = [];
  let size = 0;
  const gunzip = new Gunzip((part) => {
    size += part.length;
    if (size > MAX_DECK_BYTES) throw new MotionDeckError("中身が大きすぎて、取り込めません。");
    parts.push(part);
  });
  try {
    const packed = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    for (let at = 0; at < packed.length; at += GUNZIP_STEP) gunzip.push(packed.subarray(at, at + GUNZIP_STEP), at + GUNZIP_STEP >= packed.length);
  } catch (e) {
    throw e instanceof MotionDeckError ? e : new MotionDeckError("圧縮された中身を、元に戻せませんでした。");
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return new TextDecoder().decode(whole);
}

function slidesIn(json: unknown): { title: string; slides: unknown } {
  if (Array.isArray(json)) return { title: "", slides: json };
  const deck = rawDeck.safeParse(json);
  if (!deck.success) throw new MotionDeckError(UNKNOWN_SHAPE);
  const { name: title = "", body, bz } = deck.data;
  const packed = typeof body === "string" && body ? body : bz ? unpack(bz) : null;
  return { title: title.trim(), slides: packed === null ? body : parseJson(packed) };
}

const PAPER = "#FFFFFF";
const FAINT = 0.05;
const MAX_COLOR_CHARS = 200;
const NAMED = new Map([["white", "#fff"], ["black", "#000"]]);
const channel = (s: string) => (s.endsWith("%") ? Number(s.slice(0, -1)) / 100 : Number(s));

function parsePaint(input = ""): { hex: string; alpha: number } | undefined {
  const value = NAMED.get(input.trim().toLowerCase()) ?? input.slice(0, MAX_COLOR_CHARS);
  const digits = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-f])/i.exec(value)?.[1];
  const numbers = /rgba?\(([^()]+)\)/i.exec(value)?.[1].split(/[\s,/]+/).filter(Boolean).map(channel) ?? [];
  const long = digits && digits.length < 6 ? digits.replace(/./g, "$&$&") : digits;
  const [r, g, b, a = 1] = long ? (long.match(/../g) ?? []).map((pair, i) => parseInt(pair, 16) / (i === 3 ? 255 : 1)) : numbers;
  if (![r, g, b, a].every(Number.isFinite) || a < FAINT) return undefined;
  return { hex: toHex([r, g, b]), alpha: Math.min(a, 1) };
}

export function parseColor(input?: string): string | undefined {
  const paint = parsePaint(input);
  return paint && mix(PAPER, paint.hex, paint.alpha);
}

const WHOLE_VALUE = /^(\d[\d,]*(?:\.\d+)?)([\s\S]*)$/;
function chartOf(rows: string[][]): z.infer<typeof chartData> | null {
  const points = rows.map(([l = "", value = ""]) => {
    const [, digits, unit] = WHOLE_VALUE.exec(value.trim()) ?? [];
    return digits === undefined ? null : { l, v: Number(digits.replace(/,/g, "")), unit: unit.trim() };
  }).filter((p) => p !== null);
  if (points.length < rows.length || points.some((p) => p.unit !== points[0].unit)) return null;
  return chartData.safeParse({ rows: points, unit: points[0]?.unit }).data ?? null;
}

function rowsOf(input: unknown): string[][] | null {
  if (!Array.isArray(input) || !input.length || input.length > TABLE.rows) return null;
  const rows = input.map((row: unknown) =>
    Array.isArray(row) && row.length > 0 && row.length <= TABLE.columns ? row.map((cell: unknown) => textOrNumber.catch("").parse(cell)) : null);
  return rows.every((row) => row !== null) ? rows : null;
}

type Common = "id" | "x" | "y" | "w" | "h" | "rot" | "op" | "an" | "g" | "role";
type PartOf<T> = T extends El ? Omit<T, Common> : never;
type Part = PartOf<El>;

const fontSize = (fs = TEXT_FS, max: number) => clamp(fs, FONT.min, max);

async function partOf(raw: RawElement, embed: (src: string) => Promise<string | null>): Promise<Part | null> {
  const c = parseColor(raw.c) ?? "ink";
  const fill = parsePaint(raw.bg)?.hex ?? null;
  const r = raw.r === undefined ? undefined : clamp(raw.r, 0, MAX_RADIUS);
  const words = { s: raw.s ?? "", fs: fontSize(raw.fs, FONT.words), c, b: raw.b ? (true as const) : undefined, al: raw.al ?? "left" };
  const data = { fs: fontSize(raw.fs, FONT.data), c };
  const rows = rowsOf(raw.rows);
  switch (raw.t) {
    case "text":
      return fill ? { t: "shape", shape: "rect", ...words, fill, r } : { t: "text", ...words };
    case "box":
      return { t: "shape", shape: "rect", ...words, fill, r, stroke: raw.ln ? "line" : undefined, sh: raw.sh ? true : undefined };
    case "table":
      return rows && { t: "table", rows, ...data };
    case "ring":
      return { t: "ring", p: clamp(raw.p ?? 0, 0, 100), fs: fontSize(raw.fs, FONT.ring), c };
    case "line": {
      const chart = rows && chartOf(rows);
      return chart ? { t: "chart", kind: "line", ...chart, ...data } : rows && { t: "table", rows: [["項目", "値"], ...rows], ...data };
    }
    case "icon": {
      const n = ICON_NAMES.find((known) => known === raw.n);
      return n ? { t: "icon", n, c } : null;
    }
    case "img": {
      const src = raw.src?.startsWith("data:image/") ? await embed(raw.src) : null;
      return src ? { t: "image", src, fit: raw.fit && raw.fit !== "cover" ? "contain" : "cover", r } : null;
    }
    default:
      return null;
  }
}

function animOf({ an: raw }: RawElement, part: Part): Anim | undefined {
  const known = MOTION_KEYS.find((k) => k === raw?.k);
  if (!raw || !known) return undefined;
  const k = motionFits(known, part) ? known : "fade";
  const offset = (n: number) => clamp(n, -MAX_OFFSET, MAX_OFFSET);
  return {
    k,
    d: clamp(raw.d ?? 0, 0, MAX_DELAY),
    t: clamp(raw.t ?? defaultLength(k, part), MOTION_TIME.min, MOTION_TIME.max),
    ...(k === "move" ? { fx: offset(raw.fx ?? -200), fy: offset(raw.fy ?? 160) } : {}),
  };
}

const isGlass = (raw: RawElement) => (raw.t === "box" || raw.t === "text") && (parsePaint(raw.bg)?.alpha ?? 1) < 1;

function layersOf(raw: RawElement, id: string, room: boolean): { raw: RawElement; id: string }[] {
  if (!isGlass(raw)) return [{ raw, id }];
  const op = (raw.op ?? 1) * (parsePaint(raw.bg)?.alpha ?? 1);
  if (!raw.s?.trim() || !room) return [{ raw: { ...raw, op }, id }];
  const g = raw.g ?? `${id}-glass`;
  return [
    { raw: { ...raw, s: undefined, op, g }, id },
    { raw: { ...raw, t: "box", bg: undefined, ln: undefined, sh: undefined, g }, id: `${id}-words` },
  ];
}

const NAMES = new Map([
  ["text", "文字"], ["box", "箱"], ["table", "表"], ["ring", "割合の輪"], ["line", "折れ線"], ["icon", "アイコン"], ["img", "画像"], ["video", "動画"],
]);

async function elementsOf(items: unknown[], embed: (src: string) => Promise<string | null>): Promise<{ els: El[]; changes: string[] }> {
  const groups = new Map<string, string>();
  const groupOf = (g: string) => groups.get(g) ?? groups.set(g, `g${groups.size + 1}`).get(g);
  const els: El[] = [];
  const changes: string[] = [];
  const add = async (raw: RawElement, id: string): Promise<void> => {
    const name = NAMES.get(raw.t) ?? "知らない部品";
    const part = await partOf(raw, embed);
    const el = part && elementSchema.safeParse({
      ...part,
      id,
      x: clamp(raw.x + SOURCE_FRAME.x, COORD.min, COORD.max),
      y: clamp(raw.y + SOURCE_FRAME.y, COORD.min, COORD.max),
      w: clamp(raw.w, 0, MAX_SIZE),
      h: clamp(raw.h, 0, MAX_SIZE),
      op: raw.op === undefined ? undefined : clamp(raw.op, 0, 1),
      g: raw.g === undefined ? undefined : groupOf(raw.g),
      an: animOf(raw, part),
    });
    if (!el?.success) {
      changes.push(name);
      return;
    }
    els.push(el.data);
    if (raw.t === "line" && el.data.t === "table") changes.push("折れ線（表にします）");
    if (raw.an && !el.data.an) changes.push(`${name}の動き（動きなしにします）`);
  };
  let spare = MAX_ELEMENTS - items.length;
  for (const [i, item] of items.entries()) {
    const read = rawElement.safeParse(item);
    if (!read.success) {
      changes.push("読めない部品");
      continue;
    }
    const layers = layersOf(read.data, `e${i + 1}`, spare > 0);
    spare -= layers.length - 1;
    for (const { raw, id } of layers) await add(raw, id);
  }
  return { els, changes };
}

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

async function slideOf(input: unknown, page: number, embed: EmbedPicture): Promise<{ slide: SlideDoc; changes: string[] }> {
  const raw = rawSlide.safeParse(input);
  if (!raw.success) throw new MotionDeckError(`${page} 枚目の形が違うので、取り込めません。`);
  const { els: items, note, bg } = raw.data;
  if (items.length > MAX_ELEMENTS) throw new MotionDeckError(`${page} 枚目の部品が ${MAX_ELEMENTS} 個を超えています。`);
  const head = { id: newId("s"), master: MASTERS.get(bg) ?? "content", bg: parseColor(bg), notes: note };
  for (const size of ["normal", "small"] as const) {
    const { els, changes } = await elementsOf(items, (src) => embed(src, size));
    const slide = slideSchema.safeParse({ ...head, els });
    if (slide.success && bytesOf(slide.data) <= MAX_SLIDE_BYTES) return { slide: slide.data, changes };
  }
  throw new MotionDeckError(`${page} 枚目の画像か台本が大きすぎて、取り込めません。`);
}

export async function readMotionDeck(text: string, embed: EmbedPicture): Promise<MotionDeck> {
  const { title, slides: input } = slidesIn(parseJson(text));
  if (!Array.isArray(input)) throw new MotionDeckError(UNKNOWN_SHAPE);
  if (!input.length) throw new MotionDeckError("スライドが 1 枚も入っていません。");
  if (input.length > MAX_CANVAS_SLIDES) throw new MotionDeckError(`スライドは ${MAX_CANVAS_SLIDES} 枚までです（このファイルは ${input.length} 枚）。`);
  const slides: SlideDoc[] = [];
  const changes: Change[] = [];
  for (const [i, item] of input.entries()) {
    const read = await slideOf(item, i + 1, embed);
    slides.push(read.slide);
    changes.push(...read.changes.map((what) => ({ page: i + 1, what })));
  }
  return { title, slides, changes };
}
