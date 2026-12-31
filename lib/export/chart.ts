import { acrossFrame, compact, uprightFrame } from "@/lib/canvas/metrics";
import type { ElOf, Theme } from "@/lib/canvas/schema";
import { OfficePackage } from "./package";
import { solid } from "./paint";
import { emu, fontSize, NS, Rels, tag, xmlText } from "./xml";

const SHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const MAX_GAP = 500;

type Chart = ElOf<"chart">;

export function chartWorkbook(el: Chart): Uint8Array {
  const words = (ref: string, s: string) => tag("c", { r: ref, t: "inlineStr" }, tag("is", {}, tag("t", { "xml:space": "preserve" }, xmlText(s))));
  const rows = [
    tag("row", { r: 1 }, words("A1", "項目"), words("B1", seriesName(el))),
    ...el.rows.map((row, i) => tag("row", { r: i + 2 }, words(`A${i + 2}`, row.l), tag("c", { r: `B${i + 2}` }, tag("v", {}, String(row.v))))),
  ];
  const file = new OfficePackage();
  file.root.add("officeDocument", "xl/workbook.xml");
  const book = new Rels();
  const sheet = tag("sheet", { name: "Sheet1", sheetId: 1, "r:id": book.add("worksheet", "worksheets/sheet1.xml") });
  file.put("xl/workbook.xml", tag("workbook", { xmlns: SHEET_NS, "xmlns:r": NS["xmlns:r"] }, tag("sheets", {}, sheet)), `${SHEET_TYPE}.sheet.main+xml`, book);
  file.put("xl/worksheets/sheet1.xml", tag("worksheet", { xmlns: SHEET_NS }, tag("sheetData", {}, ...rows)), `${SHEET_TYPE}.worksheet+xml`);
  return file.zip();
}

const seriesName = (el: Chart) => (el.unit ? `値（${el.unit}）` : "値");

const WHOLE = "#,##0";
function numberFormat(v: number): string {
  if (Number.isInteger(v)) return WHOLE;
  const decimals = compact(v).split(".")[1]?.length ?? 0;
  return decimals ? `0.${"0".repeat(decimals)}` : "0";
}
const withUnit = (format: string, unit: string) => (unit ? `${format}"${unit.replace(/["\\]/g, "")}"` : format);

export function chartXml(el: Chart, theme: Theme, workbook: string): string {
  const flat = el.kind === "hbar";
  const line = el.kind === "line";
  const alpha = el.op;
  const color = solid(el.c, theme, alpha);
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
  const labelStyle = (format: string) => [
    tag("c:numFmt", { formatCode: withUnit(format, el.unit), sourceLinked: false }),
    tag("c:spPr", {}, tag("a:noFill"), tag("a:ln", {}, tag("a:noFill"))),
    words("ink", true),
    tag("c:dLblPos", { val: line ? "t" : "outEnd" }),
    tag("c:showLegendKey", { val: 0 }),
    tag("c:showVal", { val: 1 }),
    tag("c:showCatName", { val: 0 }),
    tag("c:showSerName", { val: 0 }),
    tag("c:showPercent", { val: 0 }),
    tag("c:showBubbleSize", { val: 0 }),
  ];
  const ownLabels = el.rows.flatMap(({ v }, i) => {
    const format = numberFormat(v);
    return format === WHOLE ? [] : [tag("c:dLbl", {}, tag("c:idx", { val: i }), ...labelStyle(format))];
  });
  const labels = tag("c:dLbls", {}, ...ownLabels, ...labelStyle(WHOLE));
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
    tag("c:tickLblSkip", { val: 1 }),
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
  return tag(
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
  );
}

function gapWidth(el: Chart): number {
  const { step, thick } = el.kind === "hbar" ? acrossFrame(el) : uprightFrame(el);
  return thick > 0 ? Math.min(Math.round(((step - thick) / thick) * 100), MAX_GAP) : MAX_GAP;
}

function plotArea(el: Chart): { x: number; y: number; w: number; h: number } {
  const [w, h] = [Math.max(el.w, 1), Math.max(el.h, 1)];
  if (el.kind === "hbar") {
    const { left, right } = acrossFrame(el);
    return { x: left / w, y: 0, w: (w - left - right) / w, h: 1 };
  }
  const { top, bottom } = uprightFrame(el);
  return { x: 0, y: top / h, w: 1, h: (bottom - top) / h };
}

const MIN_PLOT = 0.1;
function plotLayout(el: Chart): string {
  const area = plotArea(el);
  if (area.w < MIN_PLOT || area.h < MIN_PLOT) return tag("c:layout");
  const parts = Object.entries(area).map(([name, v]) => tag(`c:${name}`, { val: v.toFixed(5) }));
  const mode = [tag("c:layoutTarget", { val: "inner" }), tag("c:xMode", { val: "edge" }), tag("c:yMode", { val: "edge" })];
  return tag("c:layout", {}, tag("c:manualLayout", {}, ...mode, ...parts));
}
