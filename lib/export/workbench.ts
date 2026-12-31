import type { ElOf, Theme } from "@/lib/canvas/schema";
import { chartWorkbook, chartXml } from "./chart";
import { OfficePackage } from "./package";
import { placeholder, type PartLinks, type Picture, type Placeholder } from "./shapes";
import { Rels, tag } from "./xml";

export const PML = "application/vnd.openxmlformats-officedocument.presentationml";
export const OFFICE = "application/vnd.openxmlformats-officedocument";

export class Workbench extends OfficePackage {
  private readonly media = new Map<string, string>();
  private charts = 0;
  constructor(private readonly pictures: Map<string, Picture | null>, readonly theme: Theme) {
    super();
  }

  links(rels: Rels): PartLinks {
    return {
      picture: (src) => {
        const picture = this.pictures.get(src);
        if (!picture) return null;
        const name = this.media.get(src) ?? `image${this.media.size + 1}.${picture.ext}`;
        this.media.set(src, name);
        this.putBytes(`ppt/media/${name}`, picture.bytes);
        return { rel: rels.add("image", `../media/${name}`), picture };
      },
      chart: (el: ElOf<"chart">) => {
        const n = ++this.charts;
        const own = new Rels();
        const book = own.add("package", `../embeddings/Microsoft_Excel_Sheet${n}.xlsx`);
        this.putBytes(`ppt/embeddings/Microsoft_Excel_Sheet${n}.xlsx`, chartWorkbook(el));
        this.put(`ppt/charts/chart${n}.xml`, chartXml(el, this.theme, book), `${OFFICE}.drawingml.chart+xml`, own);
        return rels.add("chart", `../charts/chart${n}.xml`);
      },
    };
  }
}

export const counter = () => {
  let last = 1;
  return () => ++last;
};

export const shapeTree = (...children: string[]) =>
  tag(
    "p:spTree",
    {},
    tag("p:nvGrpSpPr", {}, tag("p:cNvPr", { id: 1, name: "" }), tag("p:cNvGrpSpPr"), tag("p:nvPr")),
    tag("p:grpSpPr", {}, tag("a:xfrm", {}, tag("a:off", { x: 0, y: 0 }), tag("a:ext", { cx: 0, cy: 0 }), tag("a:chOff", { x: 0, y: 0 }), tag("a:chExt", { cx: 0, cy: 0 }))),
    ...children,
  );

export const slotShape = (id: number, name: string, ph: Placeholder, frame: string, body: string) =>
  tag(
    "p:sp",
    {},
    tag("p:nvSpPr", {}, tag("p:cNvPr", { id, name }), tag("p:cNvSpPr", {}, tag("a:spLocks", { noGrp: true })), placeholder(ph)),
    tag("p:spPr", {}, frame, tag("a:prstGeom", { prst: "rect" }, tag("a:avLst"))),
    body,
  );

export const INHERIT_COLORS = tag("p:clrMapOvr", {}, tag("a:masterClrMapping"));
export const COLOR_MAP = tag("p:clrMap", {
  bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", accent1: "accent1", accent2: "accent2", accent3: "accent3",
  accent4: "accent4", accent5: "accent5", accent6: "accent6", hlink: "hlink", folHlink: "folHlink",
});
