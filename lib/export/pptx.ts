import { strToU8, zipSync, type Zippable } from "fflate";
import { slideHeading, slideName } from "@/lib/canvas/frame";
import { MASTER_KEYS, type El, type ElOf, type Master, type MasterKey, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { chartWorkbook, chartXml, contentTypes } from "./chart";
import { colorScheme } from "./paint";
import { coverCrop, drawElement, group, paper, placeholder, visibleParts, type Drawn, type PartLinks, type Picture, type Placeholder } from "./shapes";
import { paragraph, run, slotBody } from "./text";
import { timing, type Cue } from "./timing";
import { frame, NS, Rels, SLIDE_CX, SLIDE_CY, tag, xmlFile, xmlText, type Box } from "./xml";

export type ExportDeck = { title: string; theme: Theme; slides: SlideDoc[] };
export type ExportOptions = { motion: boolean; notes: boolean; now: Date };
export type ReadPicture = (src: string) => Promise<Picture | null>;

const PML = "application/vnd.openxmlformats-officedocument.presentationml";
const OFFICE = "application/vnd.openxmlformats-officedocument";
const LAYOUTS: Record<MasterKey, { name: string; type: string; title: string; body?: string }> = {
  cover: { name: "表紙", type: "title", title: "ctrTitle", body: "subTitle" },
  section: { name: "章の扉", type: "secHead", title: "title", body: "body" },
  content: { name: "中のページ", type: "obj", title: "title" },
};
const PAGE_NUMBER = { idx: 12, box: { x: 1040, y: 672, w: 200, h: 24 }, fs: 16 };
const FIRST_LAYOUT_ID = 2147483649;
const NOTES_CX = 6858000;
const NOTES_CY = 9144000;
const TEXT_KINDS = new Set(["type", "chars", "mark", "count", "slot", "draw", "ken"]);

class Workbench {
  readonly files: Zippable = {};
  readonly overrides: Record<string, string> = {};
  private readonly media = new Map<string, string>();
  private charts = 0;
  constructor(private readonly pictures: Map<string, Picture | null>, readonly theme: Theme) {}

  put(path: string, xml: string, type?: string, rels?: Rels) {
    this.files[path] = strToU8(xml);
    if (type) this.overrides[path] = type;
    if (!rels) return;
    const cut = path.lastIndexOf("/") + 1;
    this.files[`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`] = strToU8(rels.xml());
  }

  links(rels: Rels): PartLinks {
    return {
      picture: (src) => {
        const picture = this.pictures.get(src);
        if (!picture) return null;
        const name = this.media.get(src) ?? `image${this.media.size + 1}.${picture.ext}`;
        this.media.set(src, name);
        this.files[`ppt/media/${name}`] = [picture.bytes, { level: 0 }];
        return { rel: rels.add("image", `../media/${name}`), picture };
      },
      chart: (el: ElOf<"chart">) => {
        const n = ++this.charts;
        const own = new Rels();
        const book = own.add("package", `../embeddings/Microsoft_Excel_Sheet${n}.xlsx`);
        this.files[`ppt/embeddings/Microsoft_Excel_Sheet${n}.xlsx`] = [chartWorkbook(el), { level: 0 }];
        this.put(`ppt/charts/chart${n}.xml`, chartXml(el, this.theme, book), `${OFFICE}.drawingml.chart+xml`, own);
        return rels.add("chart", `../charts/chart${n}.xml`);
      },
    };
  }
}

const counter = () => {
  let last = 1;
  return () => ++last;
};

const shapeTree = (...children: string[]) =>
  tag(
    "p:spTree",
    {},
    tag("p:nvGrpSpPr", {}, tag("p:cNvPr", { id: 1, name: "" }), tag("p:cNvGrpSpPr"), tag("p:nvPr")),
    tag("p:grpSpPr", {}, tag("a:xfrm", {}, tag("a:off", { x: 0, y: 0 }), tag("a:ext", { cx: 0, cy: 0 }), tag("a:chOff", { x: 0, y: 0 }), tag("a:chExt", { cx: 0, cy: 0 }))),
    ...children,
  );

const slotShape = (id: number, name: string, ph: Placeholder, box: Box, body: string) =>
  tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, tag("p:cNvPr", { id, name }), tag("p:cNvSpPr", {}, tag("a:spLocks", { noGrp: true })), placeholder(ph)),
    tag("p:spPr", {}, frame("a:xfrm", box), tag("a:prstGeom", { prst: "rect" }, tag("a:avLst"))),
    body,
  );

function pageNumber(id: number, theme: Theme, value: string): string {
  const style = { fs: PAGE_NUMBER.fs, c: "muted" } as const;
  const field = run(value, style, theme)
    .replace("<a:r>", '<a:fld id="{5B1D4C5E-7A53-4C0B-9C6E-2D7F0E6A1B21}" type="slidenum">')
    .replace("</a:r>", "</a:fld>");
  const body = tag(
    "p:txBody",
    {},
    tag("a:bodyPr", { lIns: 0, tIns: 0, rIns: 0, bIns: 0, anchor: "b" }),
    tag("a:lstStyle"),
    paragraph([field], { al: "right" }, style, theme),
  );
  return slotShape(id, "ページ番号", { type: "sldNum", idx: PAGE_NUMBER.idx }, PAGE_NUMBER.box, body);
}

function logo(theme: Theme, nextId: () => number, links: PartLinks): string {
  if (!theme.logo) return "";
  return drawElement({ id: "logo", t: "image", fit: "contain", alt: "ロゴ", ...theme.logo }, nextId, theme, links)?.xml ?? "";
}

const slots = (master: Master, key: MasterKey, theme: Theme, nextId: () => number) => [
  slotShape(nextId(), "見出し", { type: LAYOUTS[key].title }, master.title, slotBody(master.title, "見出しを入力", true, theme)),
  slotShape(nextId(), "本文", { type: LAYOUTS[key].body, idx: 1 }, master.body, slotBody(master.body, "本文を入力", false, theme)),
];

function backdrop(master: Master, theme: Theme, links: PartLinks): string {
  const found = master.image ? links.picture(master.image) : null;
  if (!found) return paper(master.bg, theme);
  const fill = tag(
    "a:blipFill",
    { dpi: 0, rotWithShape: true },
    tag("a:blip", { "r:embed": found.rel }),
    coverCrop(found.picture, { x: 0, y: 0, w: 1280, h: 720 }),
    tag("a:stretch", {}, tag("a:fillRect")),
  );
  return tag("p:bg", {}, tag("p:bgPr", {}, fill, tag("a:effectLst")));
}

const INHERIT_COLORS = tag("p:clrMapOvr", {}, tag("a:masterClrMapping"));

function putLayout(bench: Workbench, key: MasterKey, index: number) {
  const { theme } = bench;
  const master = theme.masters[key];
  const rels = new Rels();
  rels.add("slideMaster", "../slideMasters/slideMaster1.xml");
  const links = bench.links(rels);
  const nextId = counter();
  const deco = master.deco.flatMap((d) => drawElement(d, nextId, theme, links)?.xml ?? []);
  const xml = tag(
    "p:sldLayout",
    { ...NS, type: LAYOUTS[key].type, preserve: true },
    tag(
      "p:cSld",
      { name: LAYOUTS[key].name },
      backdrop(master, theme, links),
      shapeTree(...deco, master.logo ? logo(theme, nextId, links) : "", ...slots(master, key, theme, nextId), master.page ? pageNumber(nextId(), theme, "‹#›") : ""),
    ),
    INHERIT_COLORS,
  );
  bench.put(`ppt/slideLayouts/slideLayout${index + 1}.xml`, xmlFile(xml), `${PML}.slideLayout+xml`, rels);
}

const COLOR_MAP = tag("p:clrMap", {
  bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", accent1: "accent1", accent2: "accent2", accent3: "accent3",
  accent4: "accent4", accent5: "accent5", accent6: "accent6", hlink: "hlink", folHlink: "folHlink",
});

function putMaster(bench: Workbench) {
  const { theme } = bench;
  const content = theme.masters.content;
  const rels = new Rels();
  const layouts = MASTER_KEYS.map((_, i) => tag("p:sldLayoutId", { id: FIRST_LAYOUT_ID + i, "r:id": rels.add("slideLayout", `../slideLayouts/slideLayout${i + 1}.xml`) }));
  rels.add("theme", "../theme/theme1.xml");
  const nextId = counter();
  const level = (heading: boolean) => {
    const body = slotBody(heading ? content.title : content.body, "", heading, theme);
    return body.slice(body.indexOf("<a:lvl1pPr"), body.indexOf("</a:lstStyle>"));
  };
  const xml = tag(
    "p:sldMaster",
    NS,
    tag("p:cSld", {}, paper(content.bg, theme), shapeTree(...slots(content, "content", theme, nextId).map((s) => s.replace('<p:ph idx="1"/>', '<p:ph type="body" idx="1"/>')), pageNumber(nextId(), theme, "‹#›"))),
    COLOR_MAP,
    tag("p:sldLayoutIdLst", {}, ...layouts),
    tag("p:txStyles", {}, tag("p:titleStyle", {}, level(true)), tag("p:bodyStyle", {}, level(false)), tag("p:otherStyle")),
  );
  bench.put("ppt/slideMasters/slideMaster1.xml", xmlFile(xml), `${PML}.slideMaster+xml`, rels);
}

function themeXml(theme: Theme): string {
  const font = (face: string) => tag("a:latin", { typeface: face }) + tag("a:ea", { typeface: face }) + tag("a:cs", { typeface: "" });
  const fill = tag("a:solidFill", {}, tag("a:schemeClr", { val: "phClr" }));
  const line = (w: number) => tag("a:ln", { w }, fill);
  const effect = tag("a:effectStyle", {}, tag("a:effectLst"));
  return xmlFile(
    tag(
      "a:theme",
      { "xmlns:a": NS["xmlns:a"], name: theme.name },
      tag(
        "a:themeElements",
        {},
        colorScheme(theme),
        tag("a:fontScheme", { name: theme.name }, tag("a:majorFont", {}, font(theme.fonts.heading)), tag("a:minorFont", {}, font(theme.fonts.body))),
        tag(
          "a:fmtScheme",
          { name: "minori space" },
          tag("a:fillStyleLst", {}, fill, fill, fill),
          tag("a:lnStyleLst", {}, line(6350), line(12700), line(19050)),
          tag("a:effectStyleLst", {}, effect, effect, effect),
          tag("a:bgFillStyleLst", {}, fill, fill, fill),
        ),
      ),
    ),
  );
}

type Piece = { els: El[]; whole: boolean };

function pieces(els: El[], title: El | undefined, subtitle: El | undefined): Piece[] {
  const out: Piece[] = [];
  for (const el of els) {
    const last = out.at(-1);
    if (last && el.g && last.els[0].g === el.g) last.els.push(el);
    else out.push({ els: [el], whole: false });
  }
  const canGroup = ({ els: list }: Piece) =>
    list.length > 1 &&
    list.every((e) => e !== title && e !== subtitle && e.t !== "table" && !(e.an && TEXT_KINDS.has(e.an.k)) && JSON.stringify(e.an) === JSON.stringify(list[0].an));
  return out.flatMap((p): Piece[] => (canGroup(p) ? [{ ...p, whole: true }] : p.els.map((el) => ({ els: [el], whole: false }))));
}

const bounds = (els: El[]): Box => {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
};

function putSlide(bench: Workbench, doc: SlideDoc, index: number, options: ExportOptions) {
  const { theme } = bench;
  const master = theme.masters[doc.master];
  const rels = new Rels();
  rels.add("slideLayout", `../slideLayouts/slideLayout${MASTER_KEYS.indexOf(doc.master) + 1}.xml`);
  const links = bench.links(rels);
  const nextId = counter();
  const shown = visibleParts(doc, options.motion);
  const said = (role: "title" | "subtitle") => shown.find((e) => e.t === "text" && e.role === role && e.s.trim() !== "");
  const title = said("title");
  const subtitle = said("subtitle");
  const cues: Cue[] = [];
  const place = (el: El): Placeholder | undefined =>
    el === title ? { type: LAYOUTS[doc.master].title } : el === subtitle ? { type: LAYOUTS[doc.master].body, idx: 1 } : undefined;
  const draw = (el: El): Drawn | null => drawElement(el, nextId, theme, links, place(el));

  const drawn = pieces(shown, title, subtitle).map(({ els, whole }) => {
    if (!whole) {
      const one = draw(els[0]);
      if (one && els[0].an) cues.push({ target: one, an: els[0].an, el: els[0] });
      return one?.xml ?? "";
    }
    const id = nextId();
    if (els[0].an) cues.push({ target: { id, build: null, filled: false }, an: els[0].an, el: els[0] });
    return group(id, "まとまり", bounds(els), undefined, els.map((el) => draw(el)?.xml ?? ""));
  });

  const xml = tag(
    "p:sld",
    { ...NS, showMasterSp: doc.bg ? false : undefined },
    tag(
      "p:cSld",
      { name: slideName(slideHeading(doc), index + 1) },
      doc.bg ? paper(doc.bg, theme) : "",
      shapeTree(doc.bg && master.logo ? logo(theme, nextId, links) : "", ...drawn, master.page ? pageNumber(nextId(), theme, String(index + 1)) : ""),
    ),
    INHERIT_COLORS,
    options.motion ? timing(cues) : "",
  );
  const path = `slide${index + 1}.xml`;
  if (options.notes && doc.notes.trim()) putNotes(bench, doc.notes, path, rels, index);
  bench.put(`ppt/slides/${path}`, xmlFile(xml), `${PML}.slide+xml`, rels);
}

const notesBox = (id: number, name: string, ph: Placeholder, at: { y: number; cy: number }, body: string) =>
  tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, tag("p:cNvPr", { id, name }), tag("p:cNvSpPr", {}, tag("a:spLocks", { noGrp: true, noRot: body ? undefined : true, noChangeAspect: body ? undefined : true })), placeholder(ph)),
    tag("p:spPr", {}, tag("a:xfrm", {}, tag("a:off", { x: 685800, y: at.y }), tag("a:ext", { cx: 5486400, cy: at.cy })), tag("a:prstGeom", { prst: "rect" }, tag("a:avLst"))),
    body,
  );
const NOTES_PICTURE = { y: 1143000, cy: 3086100 };
const NOTES_TEXT = { y: 4400550, cy: 3600450 };
const notesBody = (lines: string[]) =>
  tag("p:txBody", {}, tag("a:bodyPr"), tag("a:lstStyle"), ...lines.map((l) => tag("a:p", {}, xmlText(l) ? tag("a:r", {}, tag("a:rPr", { lang: "ja-JP", altLang: "en-US" }), tag("a:t", {}, xmlText(l))) : "")));

function putNotes(bench: Workbench, notes: string, slide: string, slideRels: Rels, index: number) {
  const rels = new Rels();
  rels.add("notesMaster", "../notesMasters/notesMaster1.xml");
  rels.add("slide", `../slides/${slide}`);
  const name = `notesSlide${index + 1}.xml`;
  slideRels.add("notesSlide", `../notesSlides/${name}`);
  const xml = tag(
    "p:notes",
    NS,
    tag("p:cSld", {}, shapeTree(
      notesBox(2, "スライド", { type: "sldImg" }, NOTES_PICTURE, ""),
      notesBox(3, "台本", { type: "body", idx: 1 }, NOTES_TEXT, notesBody(notes.split(/\r?\n/))),
    )),
    INHERIT_COLORS,
  );
  bench.put(`ppt/notesSlides/${name}`, xmlFile(xml), `${PML}.notesSlide+xml`, rels);
}

function putNotesMaster(bench: Workbench) {
  const rels = new Rels();
  rels.add("theme", "../theme/theme2.xml");
  const white = tag("p:bg", {}, tag("p:bgPr", {}, tag("a:solidFill", {}, tag("a:srgbClr", { val: "FFFFFF" })), tag("a:effectLst")));
  const xml = tag(
    "p:notesMaster",
    NS,
    tag("p:cSld", {}, white, shapeTree(
      notesBox(2, "スライド", { type: "sldImg", idx: 2 }, NOTES_PICTURE, ""),
      notesBox(3, "台本", { type: "body", idx: 3 }, NOTES_TEXT, notesBody(["台本"])),
    )),
    COLOR_MAP,
    tag("p:notesStyle", {}, tag("a:lvl1pPr", {}, tag("a:defRPr", { sz: 1200 }, tag("a:solidFill", {}, tag("a:srgbClr", { val: "1F2933" })), tag("a:latin", { typeface: "+mn-lt" }), tag("a:ea", { typeface: "+mn-ea" })))),
  );
  bench.put("ppt/notesMasters/notesMaster1.xml", xmlFile(xml), `${PML}.notesMaster+xml`, rels);
  bench.put("ppt/theme/theme2.xml", themeXml(bench.theme), `${OFFICE}.theme+xml`);
}

function putPresentation(bench: Workbench, count: number, notes: boolean) {
  const rels = new Rels();
  const master = rels.add("slideMaster", "slideMasters/slideMaster1.xml");
  const slides = Array.from({ length: count }, (_, i) => tag("p:sldId", { id: 256 + i, "r:id": rels.add("slide", `slides/slide${i + 1}.xml`) }));
  const notesMaster = notes ? rels.add("notesMaster", "notesMasters/notesMaster1.xml") : null;
  rels.add("presProps", "presProps.xml");
  rels.add("viewProps", "viewProps.xml");
  rels.add("theme", "theme/theme1.xml");
  rels.add("tableStyles", "tableStyles.xml");
  const xml = tag(
    "p:presentation",
    NS,
    tag("p:sldMasterIdLst", {}, tag("p:sldMasterId", { id: FIRST_LAYOUT_ID - 1, "r:id": master })),
    notesMaster ? tag("p:notesMasterIdLst", {}, tag("p:notesMasterId", { "r:id": notesMaster })) : "",
    tag("p:sldIdLst", {}, ...slides),
    tag("p:sldSz", { cx: SLIDE_CX, cy: SLIDE_CY }),
    tag("p:notesSz", { cx: NOTES_CX, cy: NOTES_CY }),
  );
  bench.put("ppt/presentation.xml", xmlFile(xml), `${PML}.presentation.main+xml`, rels);
  bench.put("ppt/presProps.xml", xmlFile(tag("p:presentationPr", NS)), `${PML}.presProps+xml`);
  bench.put("ppt/viewProps.xml", xmlFile(tag("p:viewPr", NS)), `${PML}.viewProps+xml`);
  bench.put(
    "ppt/tableStyles.xml",
    xmlFile(tag("a:tblStyleLst", { "xmlns:a": NS["xmlns:a"], def: "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}" })),
    `${PML}.tableStyles+xml`,
  );
}

function putDocument(bench: Workbench, title: string, now: Date) {
  const rels = new Rels();
  rels.add("officeDocument", "ppt/presentation.xml");
  rels.add("core-properties", "docProps/core.xml");
  rels.add("extended-properties", "docProps/app.xml");
  bench.files["_rels/.rels"] = strToU8(rels.xml());
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  const when = (name: string) => tag(`dcterms:${name}`, { "xsi:type": "dcterms:W3CDTF" }, stamp);
  bench.put(
    "docProps/core.xml",
    xmlFile(
      tag(
        "cp:coreProperties",
        {
          "xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
          "xmlns:dc": "http://purl.org/dc/elements/1.1/",
          "xmlns:dcterms": "http://purl.org/dc/terms/",
          "xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
        },
        tag("dc:title", {}, xmlText(title)),
        tag("dc:creator", {}, "minori space"),
        when("created"),
        when("modified"),
      ),
    ),
    "application/vnd.openxmlformats-package.core-properties+xml",
  );
  bench.put(
    "docProps/app.xml",
    xmlFile(tag("Properties", { xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" }, tag("Application", {}, "minori space"))),
    `${OFFICE}.extended-properties+xml`,
  );
}

function sourcesOf({ theme, slides }: ExportDeck, motion: boolean): string[] {
  const masters = MASTER_KEYS.map((k) => theme.masters[k]);
  const ofParts = (els: El[]) => els.flatMap((e) => (e.t === "image" ? [e.src] : []));
  return [...new Set([
    ...(theme.logo ? [theme.logo.src] : []),
    ...masters.flatMap((m) => [...(m.image ? [m.image] : []), ...ofParts(m.deco)]),
    ...slides.flatMap((s) => ofParts(visibleParts(s, motion))),
  ])];
}

export async function buildPptx(deck: ExportDeck, options: ExportOptions, readPicture: ReadPicture): Promise<{ bytes: Uint8Array<ArrayBuffer>; missingPictures: number }> {
  const pictures = new Map<string, Picture | null>();
  for (const src of sourcesOf(deck, options.motion)) pictures.set(src, await readPicture(src));
  const bench = new Workbench(pictures, deck.theme);
  const withNotes = options.notes && deck.slides.some((s) => s.notes.trim() !== "");
  bench.put("ppt/theme/theme1.xml", themeXml(deck.theme), `${OFFICE}.theme+xml`);
  MASTER_KEYS.forEach((key, i) => putLayout(bench, key, i));
  putMaster(bench);
  deck.slides.forEach((doc, i) => putSlide(bench, doc, i, options));
  if (withNotes) putNotesMaster(bench);
  putPresentation(bench, deck.slides.length, withNotes);
  putDocument(bench, deck.title, options.now);
  const types = contentTypes(
    { png: "image/png", jpeg: "image/jpeg", xlsx: `${OFFICE}.spreadsheetml.sheet` },
    bench.overrides,
  );
  return {
    bytes: zipSync({ "[Content_Types].xml": strToU8(types), ...bench.files }),
    missingPictures: [...pictures.values()].filter((p) => p === null).length,
  };
}

export const pptxName = (title: string) => `${title.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").trim().slice(0, 100) || "資料"}.pptx`;
