import { inFrame } from "@/lib/canvas/frame";
import { ICONS } from "@/lib/canvas/icons";
import { ARROW_HEAD, CELL, ICON, LINE_HEIGHT, RING } from "@/lib/canvas/metrics";
import { segments } from "@/lib/canvas/render";
import type { El, ElOf, SlideDoc, Theme } from "@/lib/canvas/schema";
import { paint, solid } from "./paint";
import { parsePath, type Segment } from "./path";
import { paragraph, run, textBody, type RunStyle } from "./text";
import { angle, emu, frame, inset, NS, percent, tag, type Box } from "./xml";

export type Picture = { bytes: Uint8Array; ext: "png" | "jpeg"; w: number; h: number };
export type PartLinks = {
  picture: (src: string) => { rel: string; picture: Picture } | null;
  chart: (el: ElOf<"chart">) => string;
};
export type Placeholder = { type?: string; idx?: number };
export type Drawn = { id: number; xml: string; build: "text" | "chart" | null; filled: boolean };

const MAX_CORNER = 50000;

const label = (s: string) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
const names = (id: number, name: string, descr?: string) => tag("p:cNvPr", { id, name, descr });

export const placeholder = (ph: Placeholder | undefined) => tag("p:nvPr", {}, ph ? tag("p:ph", { type: ph.type, idx: ph.idx }) : "");

function geometry(prst: string, guides: Record<string, number> = {}): string {
  return tag("a:prstGeom", { prst }, tag("a:avLst", {}, ...Object.entries(guides).map(([name, v]) => tag("a:gd", { name, fmla: `val ${Math.round(v)}` }))));
}
const cornered = (b: Box, radius = 0) => {
  const side = Math.min(b.w, b.h);
  return radius > 0 && side > 0 ? geometry("roundRect", { adj: Math.min((radius / side) * 100000, MAX_CORNER) }) : geometry("rect");
};

function textShape(el: ElOf<"text">, id: number, theme: Theme, ph?: Placeholder): string {
  return tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, names(id, `文字 ${label(el.s)}`), tag("p:cNvSpPr", { txBox: ph ? undefined : true }, ph ? tag("a:spLocks", { noGrp: true }) : ""), placeholder(ph)),
    tag("p:spPr", {}, frame("a:xfrm", el, el.rot), geometry("rect"), tag("a:noFill")),
    textBody(el, theme),
  );
}

const SHADOW = { blur: 28, distance: 12, alpha: 0.14 };

function box(el: ElOf<"shape">, id: number, theme: Theme): string {
  const at = el.stroke ? inset(el, 1) : el;
  const side = Math.max(Math.min(at.w, at.h), 1);
  const form = {
    rect: () => cornered(at, el.r),
    ellipse: () => geometry("ellipse"),
    arrow: () => geometry("homePlate", { adj: (Math.min(ARROW_HEAD, at.w) / side) * 100000 }),
  }[el.shape]();
  const shadow = tag(
    "a:effectLst",
    {},
    tag("a:outerShdw", { blurRad: emu(SHADOW.blur), dist: emu(SHADOW.distance), dir: angle(90), algn: "t", rotWithShape: false }, tag("a:srgbClr", { val: "000000" }, tag("a:alpha", { val: percent(SHADOW.alpha * (el.op ?? 1)) }))),
  );
  return tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, names(id, `図形 ${label(el.s)}`), tag("p:cNvSpPr"), placeholder(undefined)),
    tag(
      "p:spPr",
      {},
      frame("a:xfrm", at, el.rot),
      form,
      el.fill ? solid(el.fill, theme, el.op) : tag("a:noFill"),
      tag("a:ln", el.stroke ? { w: emu(2) } : {}, el.stroke ? solid(el.stroke, theme, el.op) : tag("a:noFill")),
      el.sh && el.fill && el.shape !== "arrow" ? shadow : "",
    ),
    textBody(el, theme),
  );
}

export function coverCrop(picture: Picture, b: Box): string {
  const [want, have] = [Math.max(b.w, 1) / Math.max(b.h, 1), picture.w / picture.h];
  const cut = (want < have ? 1 - want / have : 1 - have / want) / 2;
  if (cut < 0.0005) return "";
  const at = percent(cut);
  return tag("a:srcRect", want < have ? { l: at, r: at } : { t: at, b: at });
}

function contained(picture: Picture, b: Box): Box {
  const f = Math.min(b.w / picture.w, b.h / picture.h);
  const [w, h] = [picture.w * f, picture.h * f];
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}

function image(el: ElOf<"image">, id: number, links: PartLinks): string | null {
  const found = links.picture(el.src);
  if (!found) return null;
  const whole = el.fit === "contain";
  const at = whole ? contained(found.picture, el) : el;
  return tag(
    "p:pic",
    {},
    tag("p:nvPicPr", {}, names(id, `画像 ${id}`, el.alt), tag("p:cNvPicPr", {}, tag("a:picLocks", { noChangeAspect: true })), placeholder(undefined)),
    tag(
      "p:blipFill",
      {},
      tag("a:blip", { "r:embed": found.rel }, el.op !== undefined && el.op < 1 ? tag("a:alphaModFix", { amt: percent(el.op) }) : ""),
      whole ? "" : coverCrop(found.picture, el),
      tag("a:stretch", {}, tag("a:fillRect")),
    ),
    tag("p:spPr", {}, frame("a:xfrm", at, el.rot), cornered(at, whole ? 0 : el.r)),
  );
}

const centeredSquare = (b: Box): Box => {
  const side = Math.min(b.w, b.h);
  return { x: b.x + (b.w - side) / 2, y: b.y + (b.h - side) / 2, w: side, h: side };
};

function drawPath(d: string): string {
  const pt = ([x, y]: [number, number]) => tag("a:pt", { x: Math.round(x * 1000), y: Math.round(y * 1000) });
  const draw = (s: Segment) => {
    if (s.k === "Z") return tag("a:close");
    if (s.k === "C") return tag("a:cubicBezTo", {}, pt(s.a), pt(s.b), pt(s.to));
    return tag(s.k === "M" ? "a:moveTo" : "a:lnTo", {}, pt(s.to));
  };
  return tag("a:path", { w: ICON.size * 1000, h: ICON.size * 1000, fill: "none" }, ...parsePath(d).map(draw));
}

function icon(el: ElOf<"icon">, id: number, theme: Theme): string {
  const at = centeredSquare(el);
  return tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, names(id, `アイコン ${el.n}`), tag("p:cNvSpPr"), placeholder(undefined)),
    tag(
      "p:spPr",
      {},
      frame("a:xfrm", at, el.rot),
      tag("a:custGeom", {}, tag("a:avLst"), tag("a:gdLst"), tag("a:ahLst"), tag("a:cxnLst"), tag("a:rect", { l: "0", t: "0", r: "r", b: "b" }), tag("a:pathLst", {}, ...ICONS[el.n].map(drawPath))),
      tag("a:noFill"),
      tag("a:ln", { w: emu((at.w * ICON.stroke) / ICON.size), cap: "rnd" }, solid(el.c, theme, el.op), tag("a:round")),
    ),
  );
}

export function group(id: number, name: string, b: Box, rot: number | undefined, children: string[]): string {
  const inner = [tag("a:chOff", { x: emu(b.x), y: emu(b.y) }), tag("a:chExt", { cx: emu(b.w), cy: emu(b.h) })];
  return tag(
    "p:grpSp",
    {},
    tag("p:nvGrpSpPr", {}, names(id, name), tag("p:cNvGrpSpPr"), placeholder(undefined)),
    tag("p:grpSpPr", {}, frame("a:xfrm", b, rot, ...inner)),
    ...children,
  );
}

function ring(el: ElOf<"ring">, nextId: () => number, theme: Theme): Drawn {
  const id = nextId();
  const square = centeredSquare(el);
  const scale = square.w / RING.size;
  const circle = inset(square, (RING.size / 2 - RING.radius) * scale);
  const stroke = (color: "soft" | ElOf<"ring">["c"], cap: "rnd" | "flat") =>
    tag("a:noFill") + tag("a:ln", { w: emu(RING.stroke * scale), cap }, solid(color, theme, el.op));
  const curve = (name: string, form: string, line: string) =>
    tag("p:sp", {}, tag("p:nvSpPr", {}, names(nextId(), name), tag("p:cNvSpPr"), placeholder(undefined)), tag("p:spPr", {}, frame("a:xfrm", circle), form, line));
  const value = el.p >= 100 ? geometry("ellipse") : geometry("arc", { adj1: angle(270), adj2: angle(270 + el.p * 3.6) });
  const { id: elId, x, y, w, h, fs, op } = el;
  const children = [
    curve("輪の下地", geometry("ellipse"), stroke("soft", "flat")),
    el.p > 0 ? curve("輪の割合", value, stroke(el.c, "rnd")) : "",
    textShape({ id: elId, t: "text", s: `${el.p}%`, x, y, w, h, fs, op, c: "ink", b: true, al: "center", va: "middle" }, nextId(), theme),
  ];
  return { id, xml: group(id, `割合 ${el.p}%`, el, el.rot, children), build: null, filled: false };
}

const TABLE_URI = "http://schemas.openxmlformats.org/drawingml/2006/table";
const CHART_URI = "http://schemas.openxmlformats.org/drawingml/2006/chart";

const graphic = (id: number, name: string, b: Box, uri: string, data: string) =>
  tag(
    "p:graphicFrame",
    {},
    tag("p:nvGraphicFramePr", {}, names(id, name), tag("p:cNvGraphicFramePr", {}, tag("a:graphicFrameLocks", { noGrp: uri === TABLE_URI || undefined })), placeholder(undefined)),
    frame("p:xfrm", b),
    tag("a:graphic", {}, tag("a:graphicData", { uri }, data)),
  );

function table(el: ElOf<"table">, id: number, theme: Theme): string {
  const columns = Math.max(...el.rows.map((r) => r.length));
  const cell = (s: string | undefined, header: boolean, first: boolean) => {
    const style: RunStyle = { fs: el.fs, c: header ? "onAccent" : el.c, b: header || first, alpha: el.op };
    const runs = segments((s ?? "").replace(/\s*\n\s*/g, " ")).map((p) => run(p.text, p.strong ? { ...style, i: true } : style, theme));
    const none = (side: string) => tag(`a:${side}`, { w: 0 }, tag("a:noFill"));
    return tag(
      "a:tc",
      {},
      tag("a:txBody", {}, tag("a:bodyPr"), tag("a:lstStyle"), paragraph(runs, { al: "left", line: el.fs * LINE_HEIGHT.body }, style, theme)),
      tag(
        "a:tcPr",
        { marL: emu(el.fs * CELL.x), marR: emu(el.fs * CELL.x), marT: emu(el.fs * CELL.y), marB: emu(el.fs * CELL.y), anchor: "ctr" },
        none("lnL"),
        none("lnR"),
        none("lnT"),
        header || s === undefined ? none("lnB") : tag("a:lnB", { w: emu(1) }, solid("line", theme, el.op)),
        header && s !== undefined ? solid("accent", theme, el.op) : tag("a:noFill"),
      ),
    );
  };
  const grid = tag("a:tblGrid", {}, ...Array.from({ length: columns }, () => tag("a:gridCol", { w: emu(el.w / columns) })));
  const rows = el.rows.map((r, i) =>
    tag("a:tr", { h: emu(el.h / el.rows.length) }, ...Array.from({ length: columns }, (_, j) => cell(r[j], i === 0, j === 0))),
  );
  return graphic(id, "表", el, TABLE_URI, tag("a:tbl", {}, tag("a:tblPr", { firstRow: true, firstCol: true }), grid, ...rows));
}

export function drawElement(el: El, nextId: () => number, theme: Theme, links: PartLinks, ph?: Placeholder): Drawn | null {
  if (el.t === "ring") return ring(el, nextId, theme);
  if (el.t === "text" && !el.s.trim()) return null;
  const id = nextId();
  switch (el.t) {
    case "text":
      return { id, xml: textShape(el, id, theme, ph), build: "text", filled: false };
    case "shape":
      return { id, xml: box(el, id, theme), build: "text", filled: true };
    case "image": {
      const xml = image(el, id, links);
      return xml === null ? null : { id, xml, build: null, filled: false };
    }
    case "icon":
      return { id, xml: icon(el, id, theme), build: "text", filled: true };
    case "table":
      return { id, xml: table(el, id, theme), build: null, filled: false };
    case "chart":
      return {
        id,
        xml: graphic(id, "グラフ", el, CHART_URI, tag("c:chart", { "xmlns:c": CHART_URI, "xmlns:r": NS["xmlns:r"], "r:id": links.chart(el) })),
        build: "chart",
        filled: false,
      };
  }
}

const seen = (e: El, motion: boolean) => inFrame(motion ? e : { ...e, an: undefined }) && (motion || e.an?.k !== "ripple");
export const visibleParts = (doc: SlideDoc, motion: boolean) => doc.els.filter((e) => seen(e, motion));

export const straightened = (e: El) => (e.t === "table" || e.t === "chart") && !!e.rot && e.rot % 360 !== 0;

export const paper = (c: Parameters<typeof paint>[0], theme: Theme) => tag("p:bg", {}, tag("p:bgPr", {}, solid(c, theme), tag("a:effectLst")));
