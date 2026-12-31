/**
 * PowerPoint（.pptx / .potx）から、会社の型を読み取る。ブラウザの中だけで動かし、元のファイルはどこにも送らない。
 * 見るのは、テーマの色と書体・スライドマスター・レイアウトの背景と飾り・見出しと本文の場所。スライドの文章は型に入れない。
 */
import { unzipSync, strFromU8 } from "fflate";
import type { Color, ElOf, Master, Slot, Theme } from "@/lib/canvas/schema";
import { buildColors, distance, distinct, fromHsl, luminance, mix, toHex, toHsl, tokenize, toRgb, vivid, type Rgb } from "./color";
import { BrandError, cleanFont, clamp, fitSize, plainSection, round, slot, type BrandDraft, type Crop, type Raster } from "./draft";

const W = 1280;
const H = 720;
const MAX_UNZIPPED = 400 * 1024 * 1024;
const MAX_SLIDES_READ = 60;

/* ---------- XML ---------- */

const kids = (el: Element | null | undefined, name?: string): Element[] =>
  el ? [...el.children].filter((c) => !name || c.localName === name) : [];
const at = (el: Element | null | undefined, ...path: string[]): Element | null => {
  let now: Element | null | undefined = el;
  for (const p of path) now = kids(now, p)[0];
  return now ?? null;
};
const all = (el: Element | null | undefined, name: string): Element[] => (el ? [...el.getElementsByTagNameNS("*", name)] : []);
const n = (el: Element | null | undefined, name: string, fallback = 0): number => {
  const v = Number(el?.getAttribute(name) ?? NaN);
  return Number.isFinite(v) ? v : fallback;
};
const rid = (el: Element | null | undefined, name: string): string | null =>
  [...(el?.attributes ?? [])].find((a) => a.localName === name && (a.prefix === "r" || a.namespaceURI?.includes("relationships")))?.value ?? null;

/** 部品（スライド・レイアウト・マスター・テーマ）1 つと、そこから指しているファイル */
type Part = { path: string; root: Element; rels: Map<string, { type: string; target: string }> };

function resolvePath(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
}

class Package {
  private parts = new Map<string, Part | null>();
  constructor(readonly files: Record<string, Uint8Array>) {}

  xml(path: string): Element | null {
    const bytes = this.files[path];
    if (!bytes) return null;
    const doc = new DOMParser().parseFromString(strFromU8(bytes), "application/xml");
    return doc.getElementsByTagName("parsererror").length ? null : doc.documentElement;
  }
  part(path: string | null | undefined): Part | null {
    if (!path) return null;
    const known = this.parts.get(path);
    if (known !== undefined) return known;
    const root = this.xml(path);
    const rels: Part["rels"] = new Map();
    const cut = path.lastIndexOf("/");
    const relRoot = this.xml(`${path.slice(0, cut)}/_rels/${path.slice(cut + 1)}.rels`);
    for (const r of kids(relRoot, "Relationship")) {
      if (r.getAttribute("TargetMode") === "External") continue;
      rels.set(r.getAttribute("Id") ?? "", {
        type: (r.getAttribute("Type") ?? "").split("/").pop() ?? "",
        target: resolvePath(path, r.getAttribute("Target") ?? ""),
      });
    }
    const part = root ? { path, root, rels } : null;
    this.parts.set(path, part);
    return part;
  }
  linked(part: Part | null, type: string): Part | null {
    for (const r of part?.rels.values() ?? []) if (r.type === type) return this.part(r.target);
    return null;
  }
}

/* ---------- 色 ---------- */

type Paint = { hex: string; alpha: number };
type Scheme = { colors: Record<string, string>; map: Record<string, string> };

const PRESETS: Record<string, string> = {
  black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000", blue: "#0000FF", yellow: "#FFFF00",
  gray: "#808080", ltGray: "#D3D3D3", dkGray: "#A9A9A9", orange: "#FFA500", navy: "#000080", teal: "#008080",
};

/** srgbClr・schemeClr などの 1 つを、#rrggbb にする */
function paintOf(el: Element | null | undefined, scheme: Scheme, ph?: string): Paint | null {
  if (!el) return null;
  let hex: string | undefined;
  const val = el.getAttribute("val") ?? "";
  if (el.localName === "srgbClr") hex = `#${val}`;
  else if (el.localName === "sysClr") hex = `#${el.getAttribute("lastClr") ?? (val === "window" ? "FFFFFF" : "000000")}`;
  else if (el.localName === "schemeClr") hex = val === "phClr" ? ph : scheme.colors[scheme.map[val] ?? val];
  else if (el.localName === "prstClr") hex = PRESETS[val];
  else if (el.localName === "scrgbClr") hex = toHex(["r", "g", "b"].map((k) => (n(el, k) / 100000) * 255) as Rgb);
  else if (el.localName === "hslClr") hex = fromHsl(n(el, "hue") / 60000, n(el, "sat") / 100000, n(el, "lum") / 100000);
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  let alpha = 1;
  for (const m of kids(el)) {
    const v = n(m, "val") / 100000;
    if (m.localName === "alpha") alpha = clamp(v, 0, 1);
    else if (m.localName === "tint") hex = mix("#FFFFFF", hex, v);
    else if (m.localName === "shade") hex = mix("#000000", hex, v);
    else if (["lumMod", "lumOff", "satMod", "satOff"].includes(m.localName)) {
      const [h, s, l] = toHsl(hex);
      if (m.localName === "lumMod") hex = fromHsl(h, s, clamp(l * v, 0, 1));
      else if (m.localName === "lumOff") hex = fromHsl(h, s, clamp(l + v, 0, 1));
      else if (m.localName === "satMod") hex = fromHsl(h, clamp(s * v, 0, 1), l);
      else hex = fromHsl(h, clamp(s + v, 0, 1), l);
    }
  }
  return { hex: hex.toUpperCase(), alpha };
}

type Fill =
  | { kind: "none" }
  | { kind: "color"; hex: string; alpha: number }
  | { kind: "gradient"; stops: { at: number; hex: string; alpha: number }[]; angle: number }
  | { kind: "image"; target: string; crop?: Crop; alpha: number };

function cropOf(blipFill: Element): Crop | undefined {
  const r = at(blipFill, "srcRect");
  if (!r) return undefined;
  const [l, t, right, b] = ["l", "t", "r", "b"].map((k) => clamp(n(r, k) / 100000, 0, 0.95));
  return l || t || right || b ? { l, t, r: right, b } : undefined;
}

/** 塗りの指定を読む。指定がないときは null */
function fillOf(parent: Element | null, part: Part, scheme: Scheme, ph?: string): Fill | null {
  for (const f of kids(parent)) {
    if (f.localName === "noFill") return { kind: "none" };
    if (f.localName === "solidFill") {
      const p = paintOf(kids(f)[0], scheme, ph);
      return p && { kind: "color", ...p };
    }
    if (f.localName === "gradFill") {
      const stops = kids(at(f, "gsLst"), "gs").flatMap((g) => {
        const p = paintOf(kids(g)[0], scheme, ph);
        return p ? [{ at: n(g, "pos") / 100000, ...p }] : [];
      }).sort((a, b) => a.at - b.at);
      if (!stops.length) return null;
      return { kind: "gradient", stops, angle: n(at(f, "lin"), "ang", 5400000) / 60000 };
    }
    if (f.localName === "pattFill") {
      const p = paintOf(kids(at(f, "fgClr"))[0], scheme, ph);
      return p && { kind: "color", ...p };
    }
    if (f.localName === "blipFill") {
      const blip = at(f, "blip");
      // SVG が付いていれば、そちらのほうがきれい
      const svg = all(blip, "svgBlip")[0];
      const target = part.rels.get(rid(svg, "embed") ?? "")?.target ?? part.rels.get(rid(blip, "embed") ?? "")?.target;
      return target ? { kind: "image", target, crop: cropOf(f), alpha: n(at(blip, "alphaModFix"), "amt", 100000) / 100000 } : null;
    }
  }
  return null;
}

/* ---------- 場所 ---------- */

type Box = { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean };
type Matrix = { x: number; y: number; sx: number; sy: number };

function boxOf(xfrm: Element | null, m: Matrix): Box | null {
  const off = at(xfrm, "off");
  const ext = at(xfrm, "ext");
  if (!off || !ext) return null;
  return {
    x: m.x + n(off, "x") * m.sx, y: m.y + n(off, "y") * m.sy, w: n(ext, "cx") * m.sx, h: n(ext, "cy") * m.sy,
    rot: n(xfrm, "rot") / 60000, flipH: xfrm?.getAttribute("flipH") === "1", flipV: xfrm?.getAttribute("flipV") === "1",
  };
}
function groupMatrix(grp: Element, m: Matrix): Matrix {
  const x = at(grp, "grpSpPr", "xfrm");
  const outer = boxOf(x, m);
  const chOff = at(x, "chOff");
  const chExt = at(x, "chExt");
  if (!outer || !chOff || !chExt) return m;
  const sx = outer.w / (n(chExt, "cx") || 1);
  const sy = outer.h / (n(chExt, "cy") || 1);
  return { sx, sy, x: outer.x - n(chOff, "x") * sx, y: outer.y - n(chOff, "y") * sy };
}

/* ---------- 図形 ---------- */

const SIMPLE: Record<string, "rect" | "ellipse" | "arrow"> = {
  rect: "rect", roundRect: "rect", round2SameRect: "rect", flowChartProcess: "rect", snip1Rect: "rect", ellipse: "ellipse", flowChartConnector: "ellipse", homePlate: "arrow",
};
/** 四角・丸で表せない形の輪郭（0〜1 の座標） */
const OUTLINES: Record<string, [number, number][]> = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  rtTriangle: [[0, 0], [1, 1], [0, 1]],
  parallelogram: [[0.25, 0], [1, 0], [0.75, 1], [0, 1]],
  trapezoid: [[0.25, 0], [0.75, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  chevron: [[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]],
};

function customPath(geom: Element): string | null {
  const out: string[] = [];
  for (const path of kids(at(geom, "pathLst"), "path")) {
    const w = n(path, "w") || 1;
    const h = n(path, "h") || 1;
    const pts = (c: Element) => all(c, "pt").map((p) => {
      const [x, y] = [Number(p.getAttribute("x")), Number(p.getAttribute("y"))];
      return Number.isFinite(x) && Number.isFinite(y) ? `${x / w} ${y / h}` : null;
    });
    for (const c of kids(path)) {
      const p = pts(c);
      if (p.includes(null)) return null; // 式で決まる座標は読まない
      if (c.localName === "moveTo") out.push(`M${p[0]}`);
      else if (c.localName === "lnTo") out.push(`L${p[0]}`);
      else if (c.localName === "cubicBezTo") out.push(`C${p.join(" ")}`);
      else if (c.localName === "quadBezTo") out.push(`Q${p.join(" ")}`);
      else if (c.localName === "close") out.push("Z");
      else return null;
    }
  }
  return out.length ? out.join("") : null;
}

function gradientSvg(w: number, h: number, fill: Extract<Fill, { kind: "gradient" }>, body: (paint: string) => string): Blob {
  const a = (fill.angle * Math.PI) / 180;
  const [dx, dy] = [Math.cos(a) / 2, Math.sin(a) / 2];
  const stops = fill.stops.map((s) => `<stop offset="${s.at}" stop-color="${s.hex}" stop-opacity="${s.alpha}"/>`).join("");
  return svg(w, h, `<defs><linearGradient id="g" x1="${0.5 - dx}" y1="${0.5 - dy}" x2="${0.5 + dx}" y2="${0.5 + dy}">${stops}</linearGradient></defs>${body("url(#g)")}`);
}
const svg = (w: number, h: number, body: string) =>
  new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.round(w))}" height="${Math.max(1, Math.round(h))}" viewBox="0 0 1 1" preserveAspectRatio="none">${body}</svg>`], { type: "image/svg+xml" });

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml" };

type Deco = (ElOf<"shape"> | ElOf<"image">) & { from?: string };
type Ctx = { pkg: Package; part: Part; scheme: Scheme; raster: Raster; notes: Set<string>; fontPx: (sz: number) => number };

async function picture(ctx: Ctx, target: string, max: number, crop?: Crop) {
  const mime = MIME[target.split(".").pop()?.toLowerCase() ?? ""];
  const bytes = ctx.pkg.files[target];
  if (!bytes) return null;
  if (!mime) {
    ctx.notes.add("EMF・WMF の画像は読めないため、外しました。ロゴなら、PNG か SVG で足してください。");
    return null;
  }
  return ctx.raster(new Blob([bytes.slice()], { type: mime }), { max, crop }).catch(() => null);
}

const phOf = (sp: Element) => at(sp, "nvSpPr", "nvPr", "ph") ?? at(sp, "nvPicPr", "nvPr", "ph");
const plainText = (sp: Element) =>
  kids(at(sp, "txBody"), "p").map((p) => all(p, "t").map((t) => t.textContent ?? "").join("")).join("\n").trim();

/** マスターやレイアウトに置いてある、文字を入れる枠以外の部品 */
async function decoOf(ctx: Ctx, tree: Element | null, m: Matrix, onlyPlain = false): Promise<Deco[]> {
  const out: Deco[] = [];
  for (const el of kids(tree)) {
    if (out.length >= 40) break;
    const nv = kids(el)[0];
    if (at(nv, "cNvPr")?.getAttribute("hidden") === "1") continue;
    if (el.localName === "grpSp") {
      out.push(...(await decoOf(ctx, el, groupMatrix(el, m), onlyPlain)));
      continue;
    }
    if (!["sp", "pic", "cxnSp"].includes(el.localName) || phOf(el)) continue;
    const spPr = at(el, "spPr");
    const b = boxOf(at(spPr, "xfrm"), m);
    if (!b) continue;
    const id = `d${out.length + 1}${ctx.part.path.replace(/\D/g, "").slice(-3)}${ctx.part.path.includes("Layout") ? "l" : "m"}`;
    const place = { x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h), ...(b.rot ? { rot: round(b.rot) } : {}) };
    if (place.x > W || place.y > H || place.x + place.w < 0 || place.y + place.h < 0) continue;

    if (el.localName === "pic") {
      const fill = fillOf(el, ctx.part, ctx.scheme);
      if (fill?.kind !== "image") continue;
      const img = await picture(ctx, fill.target, Math.min(1280, Math.max(place.w, place.h) * 2), fill.crop);
      if (img) out.push({ id, t: "image", src: img.src, fit: "contain", ...place, ...(fill.alpha < 1 ? { op: fill.alpha } : {}), from: fill.target });
      continue;
    }

    const style = at(el, "style");
    const refPaint = (name: string) => {
      const ref = at(style, name);
      return ref && n(ref, "idx") > 0 ? paintOf(kids(ref)[0], ctx.scheme) : null;
    };
    const lineEl = at(spPr, "ln");
    const line = fillOf(lineEl, ctx.part, ctx.scheme) ?? (() => {
      const p = refPaint("lnRef");
      return p ? { kind: "color" as const, ...p } : null;
    })();
    const lineColor = line?.kind === "color" ? line : null;
    const geom = at(spPr, "prstGeom")?.getAttribute("prst") ?? "";
    if (el.localName === "cxnSp" || geom === "line" || geom.startsWith("straightConnector")) {
      // まっすぐな線だけを、細い四角にする
      if (!lineColor || (b.w > 3 && b.h > 3)) continue;
      const thick = Math.max(1, round(n(lineEl, "w", 9525) * Math.abs(m.sy)));
      out.push({ id, t: "shape", shape: "rect", s: "", fs: 12, c: "ink", fill: lineColor.hex as Color, ...place, w: Math.max(place.w, thick), h: Math.max(place.h, thick) });
      continue;
    }

    let fill = fillOf(spPr, ctx.part, ctx.scheme);
    if (!fill) {
      const p = refPaint("fillRef");
      fill = p ? { kind: "color", ...p } : { kind: "none" };
    }
    const s = plainText(el).slice(0, 200);
    if (onlyPlain && (s || fill.kind === "none")) continue;
    if (fill.kind === "none" && !lineColor && !s) continue;
    if (fill.kind === "image") {
      const img = await picture(ctx, fill.target, 1280, fill.crop);
      if (img) out.push({ id, t: "image", src: img.src, fit: "cover", ...place, from: fill.target });
      continue;
    }
    const run = all(at(el, "txBody"), "rPr")[0] ?? at(el, "txBody", "lstStyle", "lvl1pPr", "defRPr");
    const align = all(at(el, "txBody"), "pPr")[0]?.getAttribute("algn");
    const words = {
      s, fs: Math.round(clamp(ctx.fontPx(n(run, "sz", 1200)), 6, 200)),
      c: (fillPaint(fillOf(run, ctx.part, ctx.scheme)) ?? paintOf(kids(at(style, "fontRef"))[0], ctx.scheme)?.hex ?? "ink") as Color,
      ...(run?.getAttribute("b") === "1" ? { b: true as const } : {}),
      al: align === "ctr" ? ("center" as const) : align === "r" ? ("right" as const) : ("left" as const),
    };
    const simple = SIMPLE[geom];
    if (simple && fill.kind !== "gradient") {
      const radius = geom === "roundRect" ? (n(all(spPr, "gd")[0], "fmla") || Number(all(spPr, "gd")[0]?.getAttribute("fmla")?.split(" ")[1] ?? 16667)) / 100000 : 0;
      out.push({
        id, t: "shape", shape: simple, ...words, fill: fill.kind === "color" ? (fill.hex as Color) : null, ...place,
        ...(lineColor ? { stroke: lineColor.hex as Color } : {}),
        ...(radius ? { r: Math.round(clamp(radius * Math.min(b.w, b.h), 0, 400)) } : {}),
        ...(fill.kind === "color" && fill.alpha < 1 ? { op: fill.alpha } : {}),
      });
      continue;
    }
    if (fill.kind === "none") continue;
    // そのほかの形は、絵にして持つ
    const custom = at(spPr, "custGeom");
    const d = custom ? customPath(custom) : geom === "ellipse" ? "M0 .5A.5 .5 0 1 1 1 .5A.5 .5 0 1 1 0 .5Z" : simple ? "M0 0H1V1H0Z" : OUTLINES[geom]?.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("").concat("Z");
    if (!d) {
      ctx.notes.add("形の複雑な飾りは、一部を外しました。");
      continue;
    }
    const flip = `transform="translate(${b.flipH ? 1 : 0} ${b.flipV ? 1 : 0}) scale(${b.flipH ? -1 : 1} ${b.flipV ? -1 : 1})"`;
    const body = (paint: string, alpha = 1) => `<path d="${d}" fill="${paint}" fill-opacity="${alpha}" ${flip}/>`;
    const blob = fill.kind === "gradient" ? gradientSvg(place.w, place.h, fill, body) : svg(place.w, place.h, body(fill.hex, fill.alpha));
    const img = await ctx.raster(blob, { max: Math.min(1280, Math.max(place.w, place.h) * 1.5) }).catch(() => null);
    if (img) out.push({ id, t: "image", src: img.src, fit: "cover", ...place });
  }
  return out;
}

const fillPaint = (f: Fill | null) => (f?.kind === "color" ? f.hex : f?.kind === "gradient" ? f.stops[0].hex : null);

/* ---------- 本体 ---------- */

function schemeOf(pkg: Package, master: Part | null): { theme: Part | null; scheme: Scheme; fonts: { major: Element | null; minor: Element | null } } {
  const theme = pkg.linked(master, "theme");
  const els = at(theme?.root, "themeElements");
  const colors: Record<string, string> = {};
  for (const c of kids(at(els, "clrScheme"))) {
    const p = paintOf(kids(c)[0], { colors: {}, map: {} });
    if (p) colors[c.localName] = p.hex;
  }
  const map: Record<string, string> = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
  for (const a of at(master?.root, "clrMap")?.attributes ?? []) map[a.localName] = a.value;
  return { theme, scheme: { colors, map }, fonts: { major: at(els, "fontScheme", "majorFont"), minor: at(els, "fontScheme", "minorFont") } };
}

/** 日本語の書体 → 日本語用の指定 → 英字の書体、の順に見る */
function themeFont(font: Element | null): string {
  const face = (name: string) => at(font, name)?.getAttribute("typeface") || null;
  const jpan = kids(font, "font").find((f) => f.getAttribute("script") === "Jpan")?.getAttribute("typeface");
  return face("ea") ?? jpan ?? face("latin") ?? "";
}

const TITLE = ["title", "ctrTitle"];
type Holder = { sp: Element; part: Part };

export async function readPptx(bytes: Uint8Array, raster: Raster, fileName = ""): Promise<BrandDraft> {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new BrandError("古い形式（.ppt）か、パスワード付きのファイルです。PowerPoint で .pptx として保存し直してください。");
  }
  let files: Record<string, Uint8Array>;
  try {
    let total = 0;
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/\.(xml|rels|png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_UNZIPPED) throw new BrandError("ファイルが大きすぎます。スライドを減らして、もう一度お試しください。");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof BrandError) throw e;
    throw new BrandError("PowerPoint のファイルとして読めませんでした。");
  }
  const pkg = new Package(files);
  const pres = pkg.part("ppt/presentation.xml");
  if (!pres) throw new BrandError("PowerPoint のファイルとして読めませんでした。");

  const notes = new Set<string>();
  const cx = n(at(pres.root, "sldSz"), "cx", 12192000);
  const cy = n(at(pres.root, "sldSz"), "cy", 6858000);
  if (Math.abs(cx / cy - 16 / 9) > 0.05) notes.add("元のスライドは 16:9 ではないため、横長に合わせて配置しました。");
  const m: Matrix = { x: 0, y: 0, sx: W / cx, sy: H / cy };
  const fontPx = (sz: number) => (sz / 100) * 12700 * (H / cy);

  // スライド → レイアウト → マスターをたどる
  const slides = kids(at(pres.root, "sldIdLst"), "sldId")
    .map((s) => pkg.part(pres.rels.get(rid(s, "id") ?? "")?.target))
    .filter((p): p is Part => !!p && p.root.getAttribute("show") !== "0")
    .slice(0, MAX_SLIDES_READ);
  const masters = kids(at(pres.root, "sldMasterIdLst"), "sldMasterId")
    .map((s) => pkg.part(pres.rels.get(rid(s, "id") ?? "")?.target))
    .filter((p): p is Part => !!p);
  const layouts = masters.flatMap((ms) => [...ms.rels.values()].filter((r) => r.type === "slideLayout").map((r) => pkg.part(r.target))).filter((p): p is Part => !!p);
  if (!layouts.length) throw new BrandError("スライドマスターが見つかりませんでした。");
  const layoutOf = new Map(slides.map((s) => [s, pkg.linked(s, "slideLayout")]));
  const used = new Map<Part, number>();
  for (const l of layoutOf.values()) if (l) used.set(l, (used.get(l) ?? 0) + 1);

  const typeOf = (l: Part) => l.root.getAttribute("type") ?? "";
  const nameOf = (l: Part) => at(l.root, "cSld")?.getAttribute("name") ?? "";
  const holders = (part: Part | null): Holder[] => (part ? all(at(part.root, "cSld", "spTree"), "sp").filter(phOf).map((sp) => ({ sp, part })) : []);
  const typeIs = (h: Holder, types: string[]) => types.includes(phOf(h.sp)?.getAttribute("type") ?? "obj");
  const byUse = (a: Part, b: Part) => (used.get(b) ?? 0) - (used.get(a) ?? 0);

  const coverSlide = slides[0] ?? null;
  const coverLayout = (coverSlide && layoutOf.get(coverSlide)) ?? layouts.find((l) => typeOf(l) === "title") ?? layouts[0];
  const sectionLayout = [...layouts].sort(byUse).find((l) => l !== coverLayout && (typeOf(l) === "secHead" || /章|扉|区切|セクション|section|divider/i.test(nameOf(l)))) ?? null;
  const rest = [...layouts].sort(byUse).filter((l) => l !== coverLayout && l !== sectionLayout);
  const contentLayout =
    rest.find((l) => used.get(l) && holders(l).some((h) => typeIs(h, TITLE))) ??
    rest.find((l) => typeOf(l) === "obj") ??
    rest.find((l) => holders(l).some((h) => typeIs(h, TITLE))) ??
    rest[0] ?? coverLayout;
  const mainMaster = pkg.linked(contentLayout, "slideMaster") ?? masters[0];
  const main = schemeOf(pkg, mainMaster);

  // 実際に使われている色と書体を数える（テーマの色を直さずに、じかに色を付けている資料が多いため）
  const tally = new Map<string, number>();
  const faces = new Map<string, number>();
  const mainInk = main.scheme.colors[main.scheme.map.tx1] ?? "#000000";
  const count = (part: Part, scheme: Scheme, weight: number) => {
    // 文章の書式（txStyles）は数えない。色みのある文字色が、主役の色に見えてしまうため
    for (const f of all(at(part.root, "cSld"), "solidFill")) {
      const p = paintOf(kids(f)[0], scheme);
      if (!p || vivid(p.hex) < 0.12 || distance(p.hex, mainInk) < 30) continue;
      const near = [...tally.keys()].find((k) => distance(k, p.hex) < 12) ?? p.hex;
      tally.set(near, (tally.get(near) ?? 0) + weight * (f.parentElement?.localName === "spPr" ? 2 : 1));
    }
  };
  let letters = 0;
  for (const s of slides) {
    count(s, schemeOf(pkg, pkg.linked(layoutOf.get(s) ?? null, "slideMaster")).scheme, 1);
    for (const r of all(s.root, "r")) {
      const len = at(r, "t")?.textContent?.length ?? 0;
      const face = at(r, "rPr", "ea")?.getAttribute("typeface") ?? at(r, "rPr", "latin")?.getAttribute("typeface");
      letters += len;
      if (face && !face.startsWith("+")) faces.set(face, (faces.get(face) ?? 0) + len);
    }
  }
  for (const p of [contentLayout, mainMaster]) count(p, main.scheme, 2);
  const themeAccents = [1, 2, 3, 4, 5, 6].flatMap((i) => main.scheme.colors[`accent${i}`] ?? []);
  // テーマの 1 番目の色を実際に使っていれば、それが主役
  const lead = (c: string) => (themeAccents[0] && distance(c, themeAccents[0]) < 12 ? 1 : 0);
  const popular = [...tally].sort((a, b) => lead(b[0]) - lead(a[0]) || b[1] - a[1]).map(([c]) => c);
  // スライドで使っている色を先に、足りない分をテーマの色で補う
  const accents = distinct([...popular.filter((c) => (tally.get(c) ?? 0) >= 3), ...themeAccents, ...popular]);

  /* 背景 */
  const background = async (chain: (Part | null)[], scheme: Scheme, theme: Part | null): Promise<{ bg: string; image?: string }> => {
    for (const part of chain) {
      const bg = at(part?.root, "cSld", "bg");
      if (!part || !bg) continue;
      const ref = at(bg, "bgRef");
      let from = part;
      let fill = fillOf(at(bg, "bgPr"), part, scheme);
      if (ref) {
        const ph = paintOf(kids(ref)[0], scheme)?.hex;
        const style = kids(at(theme?.root, "themeElements", "fmtScheme", "bgFillStyleLst"))[n(ref, "idx") - 1001];
        if (theme && style) {
          const holder = style.ownerDocument.createElement("x");
          holder.appendChild(style.cloneNode(true));
          fill = fillOf(holder, theme, scheme, ph);
          from = theme;
        }
        if (!fill && ph) fill = { kind: "color", hex: ph, alpha: 1 };
      }
      const ctx: Ctx = { pkg, part: from, scheme, raster, notes, fontPx };
      if (fill?.kind === "color") return { bg: fill.hex };
      if (fill?.kind === "gradient") {
        const mid = fill.stops.reduce((a, s) => mix(a, s.hex, 0.5), fill.stops[0].hex);
        const img = await raster(gradientSvg(W, H, fill, (p) => `<rect width="1" height="1" fill="${p}"/>`), { max: W }).catch(() => null);
        return { bg: mid, image: img?.src };
      }
      if (fill?.kind === "image") {
        const img = await picture(ctx, fill.target, W, fill.crop);
        if (img) return { bg: scheme.colors.lt1 ?? "#FFFFFF", image: img.src };
      }
    }
    return { bg: scheme.colors[scheme.map.bg1] ?? "#FFFFFF" };
  };

  /* 見出し・本文の枠。スライド → レイアウト → マスターの順に、書いてある指定を採る */
  const slotOf = (chain: (Part | null)[], types: string[], masterTypes: string[], scheme: Scheme, fallback: Slot): Slot => {
    const found = chain.flatMap((p, i) => {
      const list = holders(p).filter((h) => typeIs(h, i === chain.length - 1 ? masterTypes : types));
      // いちばん広い枠を本文とみなす
      return list.sort((a, b) => area(b.sp) - area(a.sp)).slice(0, 1);
    });
    const area = (sp: Element) => {
      const e = at(sp, "spPr", "xfrm", "ext");
      return n(e, "cx") * n(e, "cy");
    };
    const master = chain.at(-1);
    const styles = at(master?.root, "txStyles", masterTypes.includes("title") ? "titleStyle" : "bodyStyle");
    const box = found.map((h) => boxOf(at(h.sp, "spPr", "xfrm"), m)).find(Boolean);
    if (!box) return fallback;
    const levels = [...found.map((h) => ({ el: at(h.sp, "txBody", "lstStyle", "lvl1pPr"), part: h.part })), ...(master ? [{ el: at(styles, "lvl1pPr"), part: master }] : [])];
    const first = <T,>(pickOne: (l: (typeof levels)[number]) => T | null | undefined) => {
      for (const l of levels) {
        const v = l.el && pickOne(l);
        if (v !== null && v !== undefined) return v;
      }
      return null;
    };
    const sz = first((l) => n(at(l.el, "defRPr"), "sz") || null);
    const c = first((l) => fillPaint(fillOf(at(l.el, "defRPr"), l.part, scheme)));
    const b = first((l) => at(l.el, "defRPr")?.getAttribute("b"));
    const algn = first((l) => l.el?.getAttribute("algn"));
    const anchor = found.map((h) => at(h.sp, "txBody", "bodyPr")?.getAttribute("anchor")).find(Boolean);
    const inset = (name: string, d: number) => n(found.map((h) => at(h.sp, "txBody", "bodyPr")).find((e) => e?.hasAttribute(name)), name, d);
    const [l, t] = [inset("lIns", 91440) * m.sx, inset("tIns", 45720) * m.sy];
    return slot(
      { x: box.x + l, y: box.y + t, w: box.w - l * 2, h: box.h - t * 2 },
      sz ? fontPx(sz) : fallback.fs,
      c ?? scheme.colors[scheme.map.tx1] ?? "#222222",
      {
        ...(b === "1" ? { b: true as const } : {}),
        al: algn === "ctr" ? "center" : algn === "r" ? "right" : "left",
        va: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
      },
    );
  };

  type Read = Omit<Master, "deco"> & { deco: Deco[] };
  const readMaster = async (layout: Part, slide: Part | null, kind: "cover" | "section" | "content"): Promise<Read> => {
    const master = pkg.linked(layout, "slideMaster") ?? mainMaster;
    const { scheme, theme } = schemeOf(pkg, master);
    const chain = [slide, layout, master];
    const deco: Deco[] = [];
    const tree = (p: Part) => at(p.root, "cSld", "spTree");
    const ctx = (part: Part): Ctx => ({ pkg, part, scheme, raster, notes, fontPx });
    if (layout.root.getAttribute("showMasterSp") !== "0") deco.push(...(await decoOf(ctx(master), tree(master), m)));
    deco.push(...(await decoOf(ctx(layout), tree(layout), m)));
    // 表紙は、スライドにじかに置いた帯や写真でできていることが多い
    if (slide) deco.push(...(await decoOf(ctx(slide), tree(slide), m, true)).filter((d) => d.w * d.h > W * H * 0.08).map((d) => ({ ...d, id: `${d.id}s` })));
    let { bg, image } = await background(chain, scheme, theme);
    // 全面の写真は、背景にする
    const full = deco.findLastIndex((d) => d.t === "image" && d.w * d.h > W * H * 0.92 && !d.op);
    if (full >= 0) {
      image = (deco[full] as ElOf<"image">).src;
      deco.splice(0, full + 1);
    }
    const isContent = kind === "content";
    const title = slotOf(chain, TITLE, ["title"], scheme, slot({ x: 80, y: isContent ? 48 : 230, w: 1120, h: isContent ? 72 : 160 }, isContent ? 36 : 56, scheme.colors.dk1 ?? "#222222", { b: true, va: isContent ? "middle" : "bottom" }));
    const body = slotOf(chain, isContent ? ["body", "obj"] : ["subTitle", "body"], ["body"], scheme, slot(isContent ? { x: title.x, y: title.y + title.h + 30, w: title.w, h: 690 - title.y - title.h - 60 } : { x: title.x, y: title.y + title.h + 20, w: title.w, h: 90 }, 24, title.c, { al: title.al }));
    bg = bg.toUpperCase();
    return { bg: bg as Color, image, deco: deco.slice(0, 40), title, body, logo: false, page: isContent && holders(layout).some((h) => typeIs(h, ["sldNum"])) };
  };

  const content = await readMaster(contentLayout, null, "content");
  const cover = await readMaster(coverLayout, coverSlide, "cover");

  // どのスライドにも同じ場所に貼ってある画像は、型の飾りとみなす（マスターに入れずに貼っている資料のため）
  const repeats = new Map<string, { times: number; el: Element; part: Part }>();
  const body = slides.filter((s) => s !== coverSlide);
  for (const s of body) {
    const seen = new Set<string>();
    for (const pic of kids(at(s.root, "cSld", "spTree"), "pic")) {
      const fill = fillOf(pic, s, main.scheme);
      const b = boxOf(at(pic, "spPr", "xfrm"), m);
      if (fill?.kind !== "image" || !b) continue;
      const key = `${fill.target}|${Math.round(b.x / 8)}|${Math.round(b.y / 8)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      repeats.set(key, { times: (repeats.get(key)?.times ?? 0) + 1, el: pic, part: s });
    }
  }
  for (const r of repeats.values()) {
    if (r.times < 3 || r.times < body.length * 0.6 || content.deco.length >= 40) continue;
    const wrap = r.el.ownerDocument.createElement("x");
    wrap.appendChild(r.el.cloneNode(true));
    const [d] = await decoOf({ pkg, part: r.part, scheme: main.scheme, raster, notes, fontPx }, wrap, m);
    if (d) content.deco.push({ ...d, id: `r${content.deco.length + 1}` });
  }

  // ロゴ：四すみの近くにある、小さめの画像
  const isLogo = (d: Deco): d is ElOf<"image"> & { from?: string } => {
    if (d.t !== "image" || !d.from || d.w * d.h > W * H * 0.06 || d.w < 24) return false;
    const mid = { x: d.x + d.w / 2, y: d.y + d.h / 2 };
    return (mid.x < W * 0.28 || mid.x > W * 0.72) && (mid.y < H * 0.2 || mid.y > H * 0.8);
  };
  const logo = content.deco.filter(isLogo).sort((a, b) => a.w * a.h - b.w * b.h).at(-1) ?? null;
  const section = sectionLayout ? await readMaster(sectionLayout, null, "section") : null;
  if (!section) notes.add("章の扉のレイアウトが見つからなかったため、主役の色のページにしました。");
  if (logo) {
    for (const ms of [content, cover, section]) {
      if (!ms) continue;
      const same = ms.deco.findIndex((d) => d.t === "image" && d.from === logo.from && Math.hypot(d.x - logo.x, d.y - logo.y) < 30 && Math.abs(d.w - logo.w) < 30);
      if (same >= 0) {
        ms.logo = true;
        ms.deco.splice(same, 1);
      }
    }
  } else notes.add("ロゴは見つかりませんでした。必要なら、画像を足してください。");

  const bg = content.image ? mostLikelyPaper(content.title.c) : content.bg;
  const ink = [content.body.c, main.scheme.colors[main.scheme.map.tx1] ?? ""].find((c) => c.startsWith("#")) ?? "#222222";
  const colors = buildColors({ bg, ink, accents: accents.filter((c) => distance(c, bg) > 30) });
  if (!section && colors.accent === colors.ink) notes.add("主役の色を読み取れませんでした。色を選び直してください。");

  const majority = [...faces].sort((a, b) => b[1] - a[1])[0];
  const explicit = majority && majority[1] > letters * 0.5 ? majority[0] : null;
  const styleFace = (name: string) => {
    const f = at(mainMaster.root, "txStyles", name, "lvl1pPr", "defRPr", "ea")?.getAttribute("typeface");
    return f && !f.startsWith("+") ? f : null;
  };
  const strip = ({ deco, ...rest }: Read): Master => ({
    ...rest,
    deco: deco.map((d, i) => {
      const copy = { ...d, id: `d${i + 1}` };
      delete copy.from;
      return copy;
    }),
  });
  const [c, k] = [strip(cover), strip(content)];
  const theme: Theme = {
    name: (fileName.replace(/\.[^.]+$/, "").trim() || "会社の型").slice(0, 60),
    colors,
    fonts: {
      heading: cleanFont(styleFace("titleStyle") ?? explicit ?? themeFont(main.fonts.major)),
      body: cleanFont(styleFace("bodyStyle") ?? explicit ?? themeFont(main.fonts.minor)),
    },
    logo: logo && { src: logo.src, x: logo.x, y: logo.y, w: logo.w, h: logo.h },
    masters: { cover: c, section: section ? strip(section) : plainSection(c, k), content: k },
  };
  const list = [...notes];
  return { theme: fitSize(tokenize(theme), list), palette: distinct([...popular, ...themeAccents], 24).slice(0, 12), notes: list };
}

/** 背景が画像のときは、見出しの文字の明るさから、紙の色を決める */
const mostLikelyPaper = (titleColor: string) => (titleColor.startsWith("#") && luminance(titleColor) > 0.5 ? toHex(toRgb("#1E2430")) : "#FFFFFF");
