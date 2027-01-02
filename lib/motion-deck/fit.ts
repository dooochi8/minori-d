import { contrast, distance, luminance, vivid } from "@/lib/brand/color";
import { inFrame } from "@/lib/canvas/frame";
import { refit } from "@/lib/canvas/layouts";
import { isLightFill } from "@/lib/canvas/metrics";
import type { Color, ColorToken, El, ElOf, SlideDoc, Theme } from "@/lib/canvas/schema";
import { SOURCE_FRAME } from "./read";

type Box = { x: number; y: number; w: number; h: number };
type Recolor = { words: (c: Color) => Color; fill: (c: Color) => Color };

const DARK = 0.03;
const PALE = 0.8;
const WHITE = 0.95;
const GRAY = 0.25;
const LIGHT_GRAY = 0.4;
const SAME = 60;
const LEGIBLE = 2.5;
const ACCENTS = ["accent", "accent2", "accent3"] as const;
const isHex = (c: Color) => c.startsWith("#");
const isHue = (c: Color) => isHex(c) && vivid(c) > GRAY && luminance(c) > DARK && luminance(c) < PALE;

const colorsOf = (el: El): Color[] => [
  ..."c" in el ? [el.c] : [],
  ...el.t === "shape" && el.fill ? [el.fill] : [],
];

function paletteOf(slides: SlideDoc[]): Recolor {
  const uses = new Map<Color, number>();
  for (const c of slides.flatMap((s) => s.els.flatMap(colorsOf)).filter(isHue)) uses.set(c, (uses.get(c) ?? 0) + 1);
  const leaders: Color[] = [];
  for (const [c] of [...uses].sort((a, b) => b[1] - a[1])) if (leaders.every((l) => distance(l, c) >= SAME)) leaders.push(c);
  const hue = (c: Color): Color => ACCENTS[leaders.findIndex((l) => distance(l, c) < SAME)] ?? c;
  return {
    words: (c) => {
      if (!isHex(c)) return c;
      if (luminance(c) > PALE) return "onAccent";
      if (luminance(c) < DARK) return "ink";
      return isHue(c) ? hue(c) : "muted";
    },
    fill: (c) => {
      if (!isHex(c)) return c;
      if (luminance(c) > WHITE) return "surface";
      if (luminance(c) > PALE) return "soft";
      if (luminance(c) < DARK) return "ink";
      if (isHue(c)) return hue(c);
      return luminance(c) > LIGHT_GRAY ? "line" : "muted";
    },
  };
}

function recolor(doc: SlideDoc, to: Recolor): SlideDoc {
  const bg = doc.bg && to.fill(doc.bg);
  return {
    ...doc,
    bg: bg === "surface" ? undefined : bg,
    els: doc.els.map((el) => {
      if (el.t === "image") return el;
      const c = to.words(el.c);
      return el.t === "shape" ? { ...el, c, fill: el.fill && to.fill(el.fill) } : { ...el, c };
    }),
  };
}

const TITLE_ZONE = SOURCE_FRAME.y + 110;
const isWords = (el: El): el is ElOf<"text"> => el.t === "text" && el.s.trim() !== "" && inFrame(el);

function withRoles(doc: SlideDoc): SlideDoc {
  const texts = doc.els.filter(isWords).sort((a, b) => b.fs - a.fs);
  const content = doc.master === "content";
  const title = content ? texts.find((e) => e.y < TITLE_ZONE && e.fs >= 24) : texts.length <= 2 ? texts[0] : undefined;
  const subtitle = content || !title ? undefined : texts[1];
  return {
    ...doc,
    els: doc.els.map((el) => {
      if (el === title) return { ...title, role: "title" as const, font: "heading" as const };
      return el === subtitle ? { ...subtitle, role: "subtitle" as const } : el;
    }),
  };
}

const within = (el: Box, frame: Box) =>
  el.x >= frame.x - 1 && el.y >= frame.y - 1 && el.x + el.w <= frame.x + frame.w + 1 && el.y + el.h <= frame.y + frame.h + 1;

function boundsOf(els: Box[]): Box {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
}

const SMALLEST = 0.6;
function intoBody(doc: SlideDoc, area: Box): SlideDoc {
  const rest = doc.els.filter((e) => !(e.t === "text" && e.role));
  const seen = rest.filter(inFrame);
  if (rest.length === doc.els.length || !seen.length || !seen.every((e) => within(e, SOURCE_FRAME))) return doc;
  const from = boundsOf(seen);
  const f = Math.max(Math.min(1, area.w / Math.max(from.w, 1), area.h / Math.max(from.h, 1)), SMALLEST);
  const into = (at: number, size: number, start: number, room: number) => Math.max(Math.min(at, start + room - size * f), start);
  const [x, y] = [into(from.x, from.w, area.x, area.w), into(from.y, from.h, area.y, area.h)];
  return {
    ...doc,
    els: doc.els.map((e) => {
      if (!rest.includes(e)) return e;
      const el: El = { ...e, x: x + (e.x - from.x) * f, y: y + (e.y - from.y) * f, w: e.w * f, h: e.h * f };
      if ("fs" in el) el.fs = Math.max(el.fs * f, 6);
      if ("r" in el && el.r !== undefined) el.r *= f;
      if (el.an?.k === "move") el.an = { ...el.an, fx: (el.an.fx ?? 0) * f, fy: (el.an.fy ?? 0) * f };
      return el;
    }),
  };
}

function legible(doc: SlideDoc, theme: Theme): SlideDoc {
  const master = theme.masters[doc.master];
  const hex = (c: Color) => (isHex(c) ? c : theme.colors[c as ColorToken]);
  const paper = doc.bg ?? (master.image ? null : master.bg);
  const behind = (el: El, index: number): Color | null => {
    if (el.t === "shape" && el.fill) return el.fill;
    const [cx, cy] = [el.x + el.w / 2, el.y + el.h / 2];
    const under = doc.els.slice(0, index).findLast((b) =>
      (b.t === "image" || (b.t === "shape" && b.fill !== null)) && (b.op ?? 1) > 0.5 && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
    if (!under) return paper;
    return under.t === "shape" ? under.fill : null;
  };
  const reads = (c: Color, on: Color) => contrast(hex(c), hex(on)) >= LEGIBLE;
  return {
    ...doc,
    els: doc.els.map((el, i) => {
      if (el.t !== "text" && el.t !== "shape" && el.t !== "icon") return el;
      const styledByTheme = el.t === "text" && el.role && !doc.bg;
      const on = styledByTheme ? null : behind(el, i);
      if (!on) return el;
      const [best] = (["ink", "bg", "onAccent"] as const).toSorted((a, b) => contrast(hex(b), hex(on)) - contrast(hex(a), hex(on)));
      const c = reads(el.c, on) ? el.c : best;
      if (el.t === "icon") return { ...el, c };
      const plain = el.an?.k === "mark" || reads("accent", on) || (el.t === "shape" && !isLightFill(el.fill));
      return { ...el, c, s: plain ? el.s : el.s.replaceAll("**", "") };
    }),
  };
}

const KEEP: Recolor = { words: (c) => c, fill: (c) => c };

export function fitToTheme(slides: SlideDoc[], theme: Theme, { matchColors }: { matchColors: boolean }): SlideDoc[] {
  const colors = matchColors ? paletteOf(slides) : KEEP;
  return slides.map((slide) => {
    const doc = withRoles(recolor(slide, colors));
    return legible(refit(doc.master === "content" ? intoBody(doc, theme.masters.content.body) : doc, theme), theme);
  });
}
