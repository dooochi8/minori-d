import { strToU8, zipSync } from "fflate";
import { letters } from "@/lib/canvas/render";
import type { ElOf, Theme } from "@/lib/canvas/schema";
import { solid } from "./paint";
import { emu, fontSize, NS, percent, Rels, tag, xmlFile, xmlText } from "./xml";

const SHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const BARS = { bar: { share: 0.56, max: 110 }, hbar: { share: 0.62, max: 64 } };
const MAX_GAP = 500;
const LABEL_LIMIT = 0.32;

type Chart = ElOf<"chart">;

export const contentTypes = (defaults: Record<string, string>, overrides: Record<string, string>) =>
  xmlFile(
    tag(
      "Types",
      { xmlns: "http://schemas.openxmlformats.org/package/2006/content-types" },
      ...Object.entries({ rels: "application/vnd.openxmlformats-package.relationships+xml", xml: "application/xml", ...defaults })
        .map(([ext, type]) => tag("Default", { Extension: ext, ContentType: type })),
      ...Object.entries(overrides).map(([path, type]) => tag("Override", { PartName: `/${path}`, ContentType: type })),
    ),
  );

export function chartWorkbook(el: Chart): Uint8Array {
  const words = (ref: string, s: string) => tag("c", { r: ref, t: "inlineStr" }, tag("is", {}, tag("t", { "xml:space": "preserve" }, xmlText(s))));
  const rows = [
    tag("row", { r: 1 }, words("A1", "項目"), words("B1", seriesName(el))),
    ...el.rows.map((row, i) => tag("row", { r: i + 2 }, words(`A${i + 2}`, row.l), tag("c", { r: `B${i + 2}` }, tag("v", {}, String(row.v))))),
  ];
  const root = new Rels();
  root.add("officeDocument", "xl/workbook.xml");
  const book = new Rels();
  const sheet = book.add("worksheet", "worksheets/sheet1.xml");
  const files: Record<string, string> = {
    "[Content_Types].xml": contentTypes({}, {
      "xl/workbook.xml": `${SHEET_TYPE}.sheet.main+xml`,
      "xl/worksheets/sheet1.xml": `${SHEET_TYPE}.worksheet+xml`,
    }),
    "_rels/.rels": root.xml(),
    "xl/workbook.xml": xmlFile(
      tag("workbook", { xmlns: SHEET_NS, "xmlns:r": NS["xmlns:r"] }, tag("sheets", {}, tag("sheet", { name: "Sheet1", sheetId: 1, "r:id": sheet }))),
    ),
    "xl/_rels/workbook.xml.rels": book.xml(),
    "xl/worksheets/sheet1.xml": xmlFile(tag("worksheet", { xmlns: SHEET_NS }, tag("sheetData", {}, ...rows))),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, s]) => [path, strToU8(s)])));
}

const seriesName = (el: Chart) => (el.unit ? `値（${el.unit}）` : "値");

function valueFormat(el: Chart): string {
  const number = el.rows.every((r) => Number.isInteger(r.v)) ? "#,##0" : "General";
  return el.unit ? `${number}"${el.unit.replace(/["\\]/g, "")}"` : number;
}

export function chartXml(el: Chart, theme: Theme, workbook: string): string {
  const flat = el.kind === "hbar";
  const line = el.kind === "line";
  const alpha = el.op;
  const color = solid(el.c, theme, alpha);
  const format = valueFormat(el);
  const count = el.rows.length;
  const words = (c: "ink" | "muted", b: boolean) =>
    tag(
      "c:txPr",
      {},
      tag("a:bodyPr"),
      tag("a:lstStyle"),
      tag("a:p", {}, tag("a:pPr", {}, tag("a:defRPr", { sz: fontSize(el.fs), b }, solid(c, theme, alpha), tag("a:latin", { typeface: "+mn-lt" }), tag("a:ea", { typeface: "+mn-ea" }))), tag("a:endParaRPr", { lang: "ja-JP" })),
    );
  const points = (value: (i: number) => string) => el.rows.map((_, i) => tag("c:pt", { idx: i }, tag("c:v", {}, value(i)))).join("");
  const labels = tag(
    "c:dLbls",
    {},
    tag("c:numFmt", { formatCode: format, sourceLinked: false }),
    tag("c:spPr", {}, tag("a:noFill"), tag("a:ln", {}, tag("a:noFill"))),
    words("ink", true),
    tag("c:dLblPos", { val: line ? "t" : "outEnd" }),
    tag("c:showLegendKey", { val: 0 }),
    tag("c:showVal", { val: 1 }),
    tag("c:showCatName", { val: 0 }),
    tag("c:showSerName", { val: 0 }),
    tag("c:showPercent", { val: 0 }),
    tag("c:showBubbleSize", { val: 0 }),
  );
  const stroke = tag("a:ln", { w: emu(5), cap: "rnd" }, color, tag("a:round"));
  const series = tag(
    "c:ser",
    {},
    tag("c:idx", { val: 0 }),
    tag("c:order", { val: 0 }),
    tag("c:tx", {}, tag("c:strRef", {}, tag("c:f", {}, "Sheet1!$B$1"), tag("c:strCache", {}, tag("c:ptCount", { val: 1 }), tag("c:pt", { idx: 0 }, tag("c:v", {}, xmlText(seriesName(el))))))),
    line ? tag("c:spPr", {}, stroke) : tag("c:spPr", {}, color),
    line
      ? tag("c:marker", {}, tag("c:symbol", { val: "circle" }), tag("c:size", { val: 13 }), tag("c:spPr", {}, solid("surface", theme, alpha), tag("a:ln", { w: emu(5) }, color)))
      : tag("c:invertIfNegative", { val: 0 }),
    labels,
    tag("c:cat", {}, tag("c:strRef", {}, tag("c:f", {}, `Sheet1!$A$2:$A$${count + 1}`), tag("c:strCache", {}, tag("c:ptCount", { val: count }), points((i) => xmlText(el.rows[i].l))))),
    tag("c:val", {}, tag("c:numRef", {}, tag("c:f", {}, `Sheet1!$B$2:$B$${count + 1}`), tag("c:numCache", {}, tag("c:formatCode", {}, "General"), tag("c:ptCount", { val: count }), points((i) => String(el.rows[i].v))))),
    line ? tag("c:smooth", { val: 0 }) : "",
  );
  const axes = [tag("c:axId", { val: 1001 }), tag("c:axId", { val: 1002 })];
  const plot = line
    ? tag("c:lineChart", {}, tag("c:grouping", { val: "standard" }), tag("c:varyColors", { val: 0 }), series, tag("c:marker", { val: 1 }), ...axes)
    : tag("c:barChart", {}, tag("c:barDir", { val: flat ? "bar" : "col" }), tag("c:grouping", { val: "clustered" }), tag("c:varyColors", { val: 0 }), series, tag("c:gapWidth", { val: gapWidth(el) }), ...axes);
  const category = tag(
    "c:catAx",
    {},
    tag("c:axId", { val: 1001 }),
    tag("c:scaling", {}, tag("c:orientation", { val: flat ? "maxMin" : "minMax" })),
    tag("c:delete", { val: 0 }),
    tag("c:axPos", { val: flat ? "l" : "b" }),
    tag("c:numFmt", { formatCode: "General", sourceLinked: false }),
    tag("c:majorTickMark", { val: "none" }),
    tag("c:minorTickMark", { val: "none" }),
    tag("c:tickLblPos", { val: "low" }),
    tag("c:spPr", {}, tag("a:ln", { w: emu(2) }, flat ? tag("a:noFill") : solid("line", theme, alpha))),
    words(flat ? "ink" : "muted", false),
    tag("c:crossAx", { val: 1002 }),
    tag("c:crosses", { val: "autoZero" }),
    tag("c:auto", { val: 0 }),
    tag("c:lblAlgn", { val: "ctr" }),
    tag("c:lblOffset", { val: 100 }),
    tag("c:noMultiLvlLbl", { val: 1 }),
  );
  const values = tag(
    "c:valAx",
    {},
    tag("c:axId", { val: 1002 }),
    tag("c:scaling", {}, tag("c:orientation", { val: "minMax" }), tag("c:max", { val: Math.max(...el.rows.map((r) => r.v)) || 1 }), tag("c:min", { val: 0 })),
    tag("c:delete", { val: 1 }),
    tag("c:axPos", { val: flat ? "t" : "l" }),
    tag("c:numFmt", { formatCode: "General", sourceLinked: false }),
    tag("c:majorTickMark", { val: "none" }),
    tag("c:minorTickMark", { val: "none" }),
    tag("c:tickLblPos", { val: "nextTo" }),
    tag("c:crossAx", { val: 1001 }),
    tag("c:crosses", { val: "autoZero" }),
    tag("c:crossBetween", { val: "between" }),
  );
  return xmlFile(
    tag(
      "c:chartSpace",
      { "xmlns:c": "http://schemas.openxmlformats.org/drawingml/2006/chart", "xmlns:a": NS["xmlns:a"], "xmlns:r": NS["xmlns:r"] },
      tag("c:date1904", { val: 0 }),
      tag("c:roundedCorners", { val: 0 }),
      tag(
        "c:chart",
        {},
        tag("c:autoTitleDeleted", { val: 1 }),
        tag("c:plotArea", {}, plotLayout(el), plot, category, values),
        tag("c:plotVisOnly", { val: 1 }),
        tag("c:dispBlanksAs", { val: "gap" }),
      ),
      tag("c:spPr", {}, tag("a:noFill"), tag("a:ln", {}, tag("a:noFill"))),
      tag("c:externalData", { "r:id": workbook }, tag("c:autoUpdate", { val: 0 })),
    ),
  );
}

function gapWidth(el: Chart): number {
  const { share, max } = el.kind === "hbar" ? BARS.hbar : BARS.bar;
  const step = Math.max((el.kind === "hbar" ? el.h : el.w) / el.rows.length, 1);
  const thick = Math.min(step * share, max);
  return Math.min(Math.round(((step - thick) / thick) * 100), MAX_GAP);
}

function plotLayout(el: Chart): string {
  const { w, h, fs } = el;
  const across = (px: number) => Math.min(px / Math.max(w, 1), 0.45);
  const down = (px: number) => Math.min(px / Math.max(h, 1), 0.45);
  const longest = Math.max(...el.rows.map((r) => letters(r.l).length));
  const left = el.kind === "hbar" ? Math.min(LABEL_LIMIT, across(longest * fs + 20)) : 0;
  const right = el.kind === "hbar" ? across(fs * 5) : 0;
  const top = el.kind === "hbar" ? 0 : down(fs * 1.8);
  const bottom = el.kind === "hbar" ? 0 : down(fs * 1.9);
  const part = (name: string, val: number) => tag(`c:${name}`, { val: percent(val) / 100000 });
  return tag(
    "c:layout",
    {},
    tag(
      "c:manualLayout",
      {},
      tag("c:layoutTarget", { val: "inner" }),
      tag("c:xMode", { val: "edge" }),
      tag("c:yMode", { val: "edge" }),
      part("x", left),
      part("y", top),
      part("w", 1 - left - right),
      part("h", 1 - top - bottom),
    ),
  );
}
