import { Gunzip } from "fflate";
import { z } from "zod";
import { ICON_NAMES } from "@/lib/canvas/icons";
import { defaultLength, MOTION_KEYS, motionFits } from "@/lib/canvas/motion";
import {
  elementSchema, MAX_CANVAS_SLIDES, MAX_DELAY, MAX_ELEMENTS, MAX_SLIDE_BYTES, newId, slideSchema,
  type Anim, type El, type MasterKey, type SlideDoc,
} from "@/lib/canvas/schema";

export class MotionDeckError extends Error {
  override name = "MotionDeckError";
}

export type Dropped = { videos: number; pictures: number; others: number };
export type MotionDeck = { title: string; slides: SlideDoc[]; dropped: Dropped };
export type EmbedPicture = (dataUrl: string) => Promise<string | null>;

export const MAX_DECK_BYTES = 40 * 1024 * 1024;
export const SOURCE_FRAME = { x: 96, y: 64, w: 1120, h: 604 };
const GUNZIP_STEP = 64 * 1024;
const TEXT_FS = 24;
const MASTERS = new Map<string | undefined, MasterKey>([["cover", "cover"], ["wave", "section"]]);

const maybe = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const flag = z.unknown().optional();
const name = z.union([z.string(), z.number()]).transform(String);
const rawAnim = z.object({ k: z.enum(MOTION_KEYS), d: maybe(z.number()), t: maybe(z.number()), fx: maybe(z.number()), fy: maybe(z.number()) });
const rawElement = z.object({
  t: z.string(),
  x: z.number(), y: z.number(), w: z.number(), h: z.number(),
  s: maybe(z.string()), fs: maybe(z.number()), c: maybe(z.string()), bg: maybe(z.string()),
  al: maybe(z.enum(["left", "center", "right"])),
  b: flag, ln: flag, sh: flag, fit: flag,
  r: maybe(z.number()), op: maybe(z.number()), p: maybe(z.number()),
  g: maybe(name), n: maybe(z.string()), src: maybe(z.string()),
  rows: maybe(z.array(z.array(name))),
  an: maybe(rawAnim),
});
type RawElement = z.infer<typeof rawElement>;
const rawSlide = z.object({ els: z.array(z.unknown()), note: z.string().catch(""), bg: maybe(z.string()) });
const rawDeck = z.object({ name: maybe(z.string()), body: z.unknown().optional(), bz: maybe(z.string()) });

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

export function hexOf(value: string | undefined): string | undefined {
  const digits = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i.exec(value ?? "")?.[1];
  if (!digits) return undefined;
  return `#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits.slice(0, 6)}`.toUpperCase();
}

const NUMBER = /-?\d[\d,]*(?:\.\d+)?/;
function chartRows(rows: string[][] = []) {
  const points = rows.map(([label = "", value = ""]) => {
    const found = NUMBER.exec(value)?.[0];
    return { l: label, v: found === undefined ? NaN : Number(found.replace(/,/g, "")), unit: found === undefined ? "" : value.slice(value.indexOf(found) + found.length).trim() };
  });
  const units = new Set(points.map((p) => p.unit));
  return { rows: points.map(({ l, v }) => ({ l, v })), unit: units.size === 1 ? [...units][0] : "" };
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

function animOf(raw: RawElement, el: { t: string; s?: string }): Anim | undefined {
  if (!raw.an) return undefined;
  const { k, d = 0, t, fx, fy } = raw.an;
  const fitting = motionFits(k, el) ? k : "fade";
  return {
    k: fitting,
    d: clamp(d, 0, MAX_DELAY),
    t: clamp(t ?? defaultLength(fitting, el), 0.1, 15),
    ...(k === "move" ? { fx: clamp(fx ?? -200, -1500, 1500), fy: clamp(fy ?? 160, -1500, 1500) } : {}),
  };
}

async function partOf(raw: RawElement, embed: EmbedPicture): Promise<Record<string, unknown> | null> {
  const { s = "", fs = TEXT_FS } = raw;
  const c = hexOf(raw.c) ?? "ink";
  const fill = hexOf(raw.bg) ?? null;
  const words = { s, fs, c, b: raw.b ? true : undefined, al: raw.al ?? "left" };
  switch (raw.t) {
    case "text":
      if (!fill) return { t: "text", ...words };
      return { t: "shape", shape: "rect", ...words, fill, r: raw.r };
    case "box":
      return { t: "shape", shape: "rect", ...words, fill, r: raw.r, stroke: raw.ln ? "line" : undefined, sh: raw.sh ? true : undefined };
    case "table":
      return { t: "table", rows: raw.rows, fs, c };
    case "ring":
      return { t: "ring", p: clamp(raw.p ?? 0, 0, 100), fs, c };
    case "line":
      return { t: "chart", kind: "line", ...chartRows(raw.rows), fs, c };
    case "icon":
      return { t: "icon", n: ICON_NAMES.find((n) => n === raw.n), c };
    case "img": {
      const src = raw.src?.startsWith("data:image/") ? await embed(raw.src) : null;
      return src ? { t: "image", src, fit: raw.fit ? "contain" : "cover", r: raw.r } : null;
    }
    default:
      return null;
  }
}

const DROPPED_AS: Record<string, keyof Dropped> = { video: "videos", img: "pictures" };

async function slideOf(input: unknown, page: number, embed: EmbedPicture, dropped: Dropped): Promise<SlideDoc> {
  const raw = rawSlide.safeParse(input);
  if (!raw.success) throw new MotionDeckError(`${page} 枚目の形が違うので、取り込めません。`);
  if (raw.data.els.length > MAX_ELEMENTS) throw new MotionDeckError(`${page} 枚目の部品が ${MAX_ELEMENTS} 個を超えています。`);
  const groups = new Map<string, string>();
  const els: El[] = [];
  for (const [i, item] of raw.data.els.entries()) {
    const read = rawElement.safeParse(item);
    const part = read.success ? await partOf(read.data, embed) : null;
    const el = read.success && part ? elementSchema.safeParse({ ...part, ...placeOf(read.data, i, groups), an: animOf(read.data, { t: String(part.t), s: read.data.s }) }) : null;
    if (el?.success) els.push(el.data);
    else dropped[(read.success && DROPPED_AS[read.data.t]) || "others"] += 1;
  }
  const master = MASTERS.get(raw.data.bg) ?? "content";
  const slide = slideSchema.safeParse({ id: newId("s"), master, bg: hexOf(raw.data.bg), notes: raw.data.note, els });
  if (!slide.success || new TextEncoder().encode(JSON.stringify(slide.data)).length > MAX_SLIDE_BYTES) {
    throw new MotionDeckError(`${page} 枚目の画像か台本が大きすぎて、取り込めません。`);
  }
  return slide.data;
}

function placeOf({ x, y, w, h, op, g }: RawElement, index: number, groups: Map<string, string>) {
  if (g !== undefined && !groups.has(g)) groups.set(g, `g${groups.size + 1}`);
  return {
    id: `e${index + 1}`, x: x + SOURCE_FRAME.x, y: y + SOURCE_FRAME.y, w, h,
    op: op === undefined ? undefined : clamp(op, 0, 1),
    g: g === undefined ? undefined : groups.get(g),
  };
}

export async function readMotionDeck(text: string, embed: EmbedPicture): Promise<MotionDeck> {
  const { title, slides: input } = slidesIn(parseJson(text));
  if (!Array.isArray(input)) throw new MotionDeckError(UNKNOWN_SHAPE);
  if (!input.length) throw new MotionDeckError("スライドが 1 枚も入っていません。");
  if (input.length > MAX_CANVAS_SLIDES) throw new MotionDeckError(`スライドは ${MAX_CANVAS_SLIDES} 枚までです（このファイルは ${input.length} 枚）。`);
  const dropped: Dropped = { videos: 0, pictures: 0, others: 0 };
  const slides: SlideDoc[] = [];
  for (const [i, slide] of input.entries()) slides.push(await slideOf(slide, i + 1, embed, dropped));
  return { title, slides, dropped };
}
