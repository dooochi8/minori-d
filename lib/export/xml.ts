type Attr = string | number | boolean | undefined;

const ILLEGAL = /[^\P{Cc}\t\n\r]|[\uFFFE\uFFFF]/gu;
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\n": "&#10;", "\t": "&#9;", "\r": "&#13;" };

export const xmlText = (s: string) => s.toWellFormed().replace(ILLEGAL, "").replace(/[&<>]/g, (c) => ENTITIES[c]);
const xmlAttr = (s: string) => s.toWellFormed().replace(ILLEGAL, "").replace(/[&<>"\n\t\r]/g, (c) => ENTITIES[c]);

export function tag(name: string, attrs: Record<string, Attr> = {}, ...children: string[]): string {
  const list = Object.entries(attrs)
    .flatMap(([k, v]) => (v === undefined ? [] : [` ${k}="${typeof v === "boolean" ? Number(v) : xmlAttr(String(v))}"`]))
    .join("");
  const inner = children.join("");
  return inner ? `<${name}${list}>${inner}</${name}>` : `<${name}${list}/>`;
}

export const xmlFile = (root: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${root}`;

const EMU_PER_PX = 9525;
export const emu = (px: number) => Math.round(px * EMU_PER_PX);
export const SLIDE_CX = emu(1280);
export const SLIDE_CY = emu(720);
export const fontSize = (px: number) => Math.round(px * 75);
export const angle = (deg: number) => Math.round((((deg % 360) + 360) % 360) * 60000) % 21600000;
export const percent = (ratio: number) => Math.round(ratio * 100000);

export type Box = { x: number; y: number; w: number; h: number };

export const inset = (b: Box, by: number): Box => ({
  x: b.x + by, y: b.y + by, w: Math.max(b.w - by * 2, 0), h: Math.max(b.h - by * 2, 0),
});

export const frame = (name: "a:xfrm" | "p:xfrm", b: Box, rot = 0, ...children: string[]) =>
  tag(name, { rot: angle(rot) || undefined }, tag("a:off", { x: emu(b.x), y: emu(b.y) }), tag("a:ext", { cx: emu(b.w), cy: emu(b.h) }), ...children);

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const NS = {
  "xmlns:a": "http://schemas.openxmlformats.org/drawingml/2006/main",
  "xmlns:r": REL,
  "xmlns:p": "http://schemas.openxmlformats.org/presentationml/2006/main",
};

export type RelType =
  | "officeDocument" | "extended-properties" | "slideMaster" | "slideLayout" | "slide" | "theme" | "notesMaster"
  | "notesSlide" | "presProps" | "viewProps" | "tableStyles" | "image" | "chart" | "package" | "worksheet" | "core-properties";

export class Rels {
  private readonly list: { type: RelType; target: string }[] = [];
  add(type: RelType, target: string): string {
    const known = this.list.findIndex((r) => r.type === type && r.target === target);
    return `rId${known >= 0 ? known + 1 : this.list.push({ type, target })}`;
  }
  xml(): string {
    const base = (type: RelType) =>
      type === "core-properties" ? "http://schemas.openxmlformats.org/package/2006/relationships/metadata" : REL;
    return xmlFile(
      tag(
        "Relationships",
        { xmlns: "http://schemas.openxmlformats.org/package/2006/relationships" },
        ...this.list.map((r, i) => tag("Relationship", { Id: `rId${i + 1}`, Type: `${base(r.type)}/${r.type}`, Target: r.target })),
      ),
    );
  }
}
