import { slideHeading, slideName } from "@/lib/canvas/frame";
import { MASTER_KEYS, type El, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { LAYOUTS, logo, MASTER_ID, pageNumber, putLayout, putMaster, putTheme } from "./master";
import { NOTES_SIZE, putNotes, putNotesMaster } from "./notes";
import { drawElement, group, paper, straightened, visibleParts, type Drawn, type Picture, type Placeholder } from "./shapes";
import { timing, type Cue } from "./timing";
import { counter, INHERIT_COLORS, OFFICE, PML, shapeTree, Workbench } from "./workbench";
import { NS, Rels, SLIDE_CX, SLIDE_CY, tag, xmlText, type Box } from "./xml";

export type ExportDeck = { title: string; theme: Theme; slides: SlideDoc[] };
export type ExportOptions = { motion: boolean; notes: boolean; now: Date };
export type ReadPicture = (src: string) => Promise<Picture | null>;
export type Exported = { bytes: Uint8Array<ArrayBuffer>; missingPictures: number; straightened: number };

const FIRST_SLIDE_ID = 256;
const UNGROUPABLE = new Set(["type", "chars", "mark", "count", "slot", "draw", "ken"]);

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
    list.every((e) => e !== title && e !== subtitle && e.t !== "table" && !(e.an && UNGROUPABLE.has(e.an.k)) && JSON.stringify(e.an) === JSON.stringify(list[0].an));
  return out.flatMap((p): Piece[] => (canGroup(p) ? [{ ...p, whole: true }] : p.els.map((el) => ({ els: [el], whole: false }))));
}

const bounds = (els: El[]): Box => {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
};

function putSlide(bench: Workbench, doc: SlideDoc, index: number, motion: boolean) {
  const { theme } = bench;
  const master = theme.masters[doc.master];
  const rels = new Rels();
  rels.add("slideLayout", `../slideLayouts/slideLayout${MASTER_KEYS.indexOf(doc.master) + 1}.xml`);
  const links = bench.links(rels);
  const nextId = counter();
  const shown = visibleParts(doc, motion);
  const said = (role: "title" | "subtitle") => shown.find((e) => e.t === "text" && e.role === role && e.s.trim() !== "");
  const title = said("title");
  const subtitle = said("subtitle");
  const layout = LAYOUTS[doc.master];
  const place = (el: El): Placeholder | undefined => (el === title ? layout.title : el === subtitle ? layout.body : undefined);
  const draw = (el: El): Drawn | null => drawElement(el, nextId, theme, links, place(el));
  const drawPiece = ({ els, whole }: Piece): Drawn | null => {
    if (!whole) return draw(els[0]);
    const id = nextId();
    const children = els.flatMap((el) => draw(el)?.xml ?? []);
    return children.length ? { id, xml: group(id, "まとまり", bounds(els), undefined, children), build: null, filled: false } : null;
  };

  const cues: Cue[] = [];
  const drawn = pieces(shown, title, subtitle).flatMap((piece) => {
    const target = drawPiece(piece);
    const [el] = piece.els;
    if (target && el.an) cues.push({ target, an: el.an, el });
    return target?.xml ?? [];
  });

  const xml = tag(
    "p:sld",
    { ...NS, showMasterSp: doc.bg ? false : undefined },
    tag(
      "p:cSld",
      { name: slideName(slideHeading({ ...doc, els: shown }), index + 1) },
      doc.bg ? paper(doc.bg, theme) : "",
      shapeTree(doc.bg && master.logo ? logo(theme, nextId, links) : "", ...drawn, master.page ? pageNumber(nextId(), theme, String(index + 1)) : ""),
    ),
    INHERIT_COLORS,
    motion ? timing(cues) : "",
  );
  const path = `slide${index + 1}.xml`;
  if (doc.notes.trim()) putNotes(bench, doc.notes, path, rels, index);
  bench.put(`ppt/slides/${path}`, xml, `${PML}.slide+xml`, rels);
}

function putPresentation(bench: Workbench, count: number, notes: boolean) {
  const rels = new Rels();
  const master = rels.add("slideMaster", "slideMasters/slideMaster1.xml");
  const slides = Array.from({ length: count }, (_, i) => tag("p:sldId", { id: FIRST_SLIDE_ID + i, "r:id": rels.add("slide", `slides/slide${i + 1}.xml`) }));
  const notesMaster = notes ? rels.add("notesMaster", "notesMasters/notesMaster1.xml") : null;
  rels.add("presProps", "presProps.xml");
  rels.add("viewProps", "viewProps.xml");
  rels.add("theme", "theme/theme1.xml");
  rels.add("tableStyles", "tableStyles.xml");
  const xml = tag(
    "p:presentation",
    NS,
    tag("p:sldMasterIdLst", {}, tag("p:sldMasterId", { id: MASTER_ID, "r:id": master })),
    notesMaster ? tag("p:notesMasterIdLst", {}, tag("p:notesMasterId", { "r:id": notesMaster })) : "",
    tag("p:sldIdLst", {}, ...slides),
    tag("p:sldSz", { cx: SLIDE_CX, cy: SLIDE_CY }),
    tag("p:notesSz", NOTES_SIZE),
  );
  bench.put("ppt/presentation.xml", xml, `${PML}.presentation.main+xml`, rels);
  bench.put("ppt/presProps.xml", tag("p:presentationPr", NS), `${PML}.presProps+xml`);
  bench.put("ppt/viewProps.xml", tag("p:viewPr", NS), `${PML}.viewProps+xml`);
  bench.put(
    "ppt/tableStyles.xml",
    tag("a:tblStyleLst", { "xmlns:a": NS["xmlns:a"], def: "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}" }),
    `${PML}.tableStyles+xml`,
  );
}

function putDocument(bench: Workbench, title: string, now: Date) {
  bench.root.add("officeDocument", "ppt/presentation.xml");
  bench.root.add("core-properties", "docProps/core.xml");
  bench.root.add("extended-properties", "docProps/app.xml");
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  const when = (name: string) => tag(`dcterms:${name}`, { "xsi:type": "dcterms:W3CDTF" }, stamp);
  const core = {
    "xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
    "xmlns:dc": "http://purl.org/dc/elements/1.1/",
    "xmlns:dcterms": "http://purl.org/dc/terms/",
    "xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
  };
  bench.put(
    "docProps/core.xml",
    tag("cp:coreProperties", core, tag("dc:title", {}, xmlText(title)), tag("dc:creator", {}, "minori space"), when("created"), when("modified")),
    "application/vnd.openxmlformats-package.core-properties+xml",
  );
  bench.put(
    "docProps/app.xml",
    tag("Properties", { xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" }, tag("Application", {}, "minori space")),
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

export async function buildPptx(deck: ExportDeck, options: ExportOptions, readPicture: ReadPicture): Promise<Exported> {
  const pictures = new Map<string, Picture | null>();
  for (const src of sourcesOf(deck, options.motion)) pictures.set(src, await readPicture(src));
  const bench = new Workbench(pictures, deck.theme);
  const slides = options.notes ? deck.slides : deck.slides.map((s) => ({ ...s, notes: "" }));
  const withNotes = slides.some((s) => s.notes.trim() !== "");
  putTheme(bench, 1);
  MASTER_KEYS.forEach((key, i) => putLayout(bench, key, i));
  putMaster(bench);
  slides.forEach((doc, i) => putSlide(bench, doc, i, options.motion));
  if (withNotes) putNotesMaster(bench);
  putPresentation(bench, slides.length, withNotes);
  putDocument(bench, deck.title, options.now);
  return {
    bytes: bench.zip(),
    missingPictures: [...pictures.values()].filter((p) => p === null).length,
    straightened: slides.flatMap((s) => visibleParts(s, options.motion)).filter(straightened).length,
  };
}

export const pptxName = (title: string) => `${title.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").trim().slice(0, 100) || "資料"}.pptx`;
