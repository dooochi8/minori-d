import { putTheme } from "./master";
import { placeholder, type Placeholder } from "./shapes";
import { COLOR_MAP, INHERIT_COLORS, PML, shapeTree, type Workbench } from "./workbench";
import { NS, Rels, tag, xmlText } from "./xml";

export const NOTES_SIZE = { cx: 6858000, cy: 9144000 };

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

export function putNotes(bench: Workbench, notes: string, slide: string, slideRels: Rels, index: number) {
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
  bench.put(`ppt/notesSlides/${name}`, xml, `${PML}.notesSlide+xml`, rels);
}

export function putNotesMaster(bench: Workbench) {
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
  bench.put("ppt/notesMasters/notesMaster1.xml", xml, `${PML}.notesMaster+xml`, rels);
  putTheme(bench, 2);
}
