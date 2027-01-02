import { contrast, distance, distinct, luminance, vivid } from "@/lib/brand/color";
import { boundsOf, inFrame } from "@/lib/canvas/frame";
import { refit, shape } from "@/lib/canvas/layouts";
import { isLightFill } from "@/lib/canvas/metrics";
import { FONT, MAX_ELEMENTS, withinLimits, type Color, type El, type ElOf, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { SLIDE_HEIGHT } from "@/lib/deck/types";
import { hexOf } from "@/lib/export/paint";
import { SOURCE_FRAME } from "./read";

type Box = { x: number; y: number; w: number; h: number };
type Recolor = { words: (c: Color) => Color; fill: (c: Color) => Color };

const LUMINANCE = { dark: 0.03, midGray: 0.4, pale: 0.8, white: 0.95 };
const MIN_VIVID = 0.25;
const SAME_HUE_DISTANCE = 60;
const MIN_CONTRAST = 3;
const SEE_THROUGH = 0.5;
const ACCENTS = ["accent", "accent2", "accent3"] as const;

const isHex = (c: Color) => c.startsWith("#");
const isHue = (c: Color) => isHex(c) && vivid(c) > MIN_VIVID && luminance(c) > LUMINANCE.dark && luminance(c) < LUMINANCE.pale;
const colorsOf = (el: El): Color[] => (el.t === "image" ? [] : el.t === "shape" && el.fill ? [el.c, el.fill] : [el.c]);

function paletteOf(slides: SlideDoc[]): Recolor {
  const uses = new Map<Color, number>();
  for (const c of slides.flatMap((s) => s.els.flatMap(colorsOf)).filter(isHue)) uses.set(c, (uses.get(c) ?? 0) + 1);
  const leaders = distinct([...uses].sort((a, b) => b[1] - a[1]).map(([c]) => c), SAME_HUE_DISTANCE);
  const hue = (c: Color): Color => ACCENTS[leaders.findIndex((l) => distance(l, c) < SAME_HUE_DISTANCE)] ?? c;
  return {
    words: (c) => {
      if (!isHex(c)) return c;
      if (luminance(c) > LUMINANCE.pale) return "onAccent";
      if (luminance(c) < LUMINANCE.dark) return "ink";
      return isHue(c) ? hue(c) : "muted";
    },
    fill: (c) => {
      if (!isHex(c)) return c;
      if (luminance(c) > LUMINANCE.white) return "surface";
      if (luminance(c) > LUMINANCE.pale) return "soft";
      if (luminance(c) < LUMINANCE.dark) return "ink";
      if (isHue(c)) return hue(c);
      return luminance(c) > LUMINANCE.midGray ? "line" : "muted";
    },
  };
}

type Solid = Extract<El, { t: "image" | "shape" }>;
const isSolid = (b: El): b is Solid => (b.t === "image" || (b.t === "shape" && b.fill !== null)) && (b.op ?? 1) > SEE_THROUGH;

function covers(b: Solid, x: number, y: number): boolean {
  const [dx, dy] = [(x - b.x - b.w / 2) / (b.w / 2), (y - b.y - b.h / 2) / (b.h / 2)];
  return b.t === "shape" && b.shape === "ellipse" ? dx * dx + dy * dy <= 1 : Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
}
const under = (el: El, below: El[]): Solid | undefined =>
  below.filter(isSolid).findLast((b) => covers(b, el.x + el.w / 2, el.y + el.h / 2));

function recolor(doc: SlideDoc, to: Recolor): SlideDoc {
  const bg = doc.bg && to.fill(doc.bg);
  return {
    ...doc,
    bg: bg === "surface" ? undefined : bg,
    els: doc.els.map((el, i) => {
      if (el.t === "image") return el;
      if (el.t === "shape" && el.fill) return { ...el, c: to.words(el.c), fill: to.fill(el.fill) };
      return under(el, doc.els.slice(0, i))?.t === "image" ? el : { ...el, c: to.words(el.c) };
    }),
  };
}

const TITLE_ZONE = SOURCE_FRAME.y + 110;
const TITLE_MIN_FS = 24;
const isWords = (el: El): el is ElOf<"text"> => el.t === "text" && el.s.trim() !== "" && inFrame(el);

const within = (el: Box, frame: Box) =>
  el.x >= frame.x - 1 && el.y >= frame.y - 1 && el.x + el.w <= frame.x + frame.w + 1 && el.y + el.h <= frame.y + frame.h + 1;

const MIN_SCALE = 0.6;
function fitInto(els: El[], area: Box): El[] {
  const seen = els.filter(inFrame);
  if (!seen.length) return els;
  const from = boundsOf(seen);
  const f = Math.max(Math.min(1, area.w / Math.max(from.w, 1), area.h / Math.max(from.h, 1)), MIN_SCALE);
  const start = (at: number, size: number, min: number, room: number) => Math.max(Math.min(at, min + room - size * f), min);
  const [x, y] = [start(from.x, from.w, area.x, area.w), start(from.y, from.h, area.y, area.h)];
  return els.map((e) => {
    const el: El = { ...e, x: x + (e.x - from.x) * f, y: y + (e.y - from.y) * f, w: e.w * f, h: e.h * f };
    if ("fs" in el) el.fs = Math.max(el.fs * f, FONT.min);
    if ("r" in el && el.r !== undefined) el.r *= f;
    if (el.an?.k === "move") el.an = { ...el.an, fx: (el.an.fx ?? 0) * f, fy: (el.an.fy ?? 0) * f };
    return el;
  });
}

function place(doc: SlideDoc, theme: Theme): SlideDoc {
  const content = doc.master === "content";
  const texts = doc.els.filter(isWords).sort((a, b) => b.fs - a.fs);
  const title = content ? texts.find((e) => e.y < TITLE_ZONE && e.fs >= TITLE_MIN_FS) : texts[0];
  const rest = doc.els.filter((e) => e !== title);
  const movable = rest.filter(inFrame).every((e) => within(e, SOURCE_FRAME) && (content || e.t === "text" || e.t === "shape"));
  if (!title || !movable) return doc;
  const subtitle = !content && rest.length === 1 ? texts[1] : undefined;
  const { body } = theme.masters[doc.master];
  const room = content ? body : { ...body, h: Math.max(body.h, SLIDE_HEIGHT - SOURCE_FRAME.y - body.y) };
  const moved = new Map(fitInto(rest, room).map((e) => [e.id, e]));
  const els = doc.els.map((el): El => {
    if (el === title) return { ...title, role: "title", font: "heading" };
    return el === subtitle ? { ...subtitle, role: "subtitle" } : moved.get(el.id) ?? el;
  });
  return refit({ ...doc, els }, theme);
}

const BOARD = { margin: 16, r: 20, fade: 0.4 };
function boardUnder(el: El): El {
  const { margin, r, fade } = BOARD;
  const box = { x: el.x - margin, y: el.y - margin, w: el.w + margin * 2, h: el.h + margin * 2 };
  return { ...shape("", box, { r, fill: "surface" }), id: `${el.id}-board`, g: el.g, an: el.an && { k: "fade", d: el.an.d, t: fade } };
}

function legible(doc: SlideDoc, theme: Theme): SlideDoc {
  const master = theme.masters[doc.master];
  const reads = (c: Color, on: Color) => contrast(hexOf(c, theme), hexOf(on, theme)) >= MIN_CONTRAST;
  const readable = (c: Color, on: Color): Color => {
    if (reads(c, on)) return c;
    const [best] = (["ink", "bg", "onAccent"] as const).toSorted((a, b) => contrast(hexOf(b, theme), hexOf(on, theme)) - contrast(hexOf(a, theme), hexOf(on, theme)));
    return best;
  };
  const els: El[] = [];
  let spare = MAX_ELEMENTS - doc.els.length;
  const fix = (el: El): El[] => {
    if (el.t === "image") return [el];
    const own = el.t === "shape" ? el.fill : null;
    const below = own ? undefined : under(el, els);
    const styledByTheme = !own && !below && !doc.bg;
    if (styledByTheme && el.t === "text" && el.role) return [el];
    const behind = below ?? (styledByTheme ? under(el, master.deco) : undefined);
    const onPicture = behind?.t === "image" || (styledByTheme && !behind && !!master.image);
    const on = own ?? (behind?.t === "shape" ? behind.fill : null) ?? doc.bg ?? master.bg;
    if (el.t === "ring" || el.t === "chart") {
      const clear = !onPicture && reads("ink", on) && (el.t === "ring" || reads("muted", on));
      if (clear || spare <= 0) return [{ ...el, c: readable(el.c, on) }];
      spare -= 1;
      return [boardUnder(el), { ...el, c: readable(el.c, "surface") }];
    }
    if (onPicture) return [below ? el : { ...el, c: master.body.c }];
    const c = readable(el.c, on);
    if (el.t !== "text" && el.t !== "shape") return [{ ...el, c }];
    const keepsMarks = el.an?.k === "mark" || reads("accent", on) || (el.t === "shape" && !isLightFill(el.fill));
    return [{ ...el, c, s: keepsMarks ? el.s : el.s.replaceAll("**", "") }];
  };
  for (const el of doc.els) els.push(...fix(el));
  return { ...doc, els };
}

const KEEP: Recolor = { words: (c) => c, fill: (c) => c };

export function fitToTheme(slides: SlideDoc[], theme: Theme, { matchColors }: { matchColors: boolean }): SlideDoc[] {
  const colors = matchColors ? paletteOf(slides) : KEEP;
  return slides.map((slide) => withinLimits(legible(place(recolor(slide, colors), theme), theme)));
}
