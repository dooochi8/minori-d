import { PAGE_NUMBER } from "@/lib/canvas/metrics";
import { MASTER_KEYS, type Master, type MasterKey, type Slot, type Theme } from "@/lib/canvas/schema";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { colorScheme } from "./paint";
import { coverCrop, drawElement, paper, type PartLinks, type Placeholder } from "./shapes";
import { paragraph, runProps, slotBody, slotLevel } from "./text";
import { COLOR_MAP, counter, INHERIT_COLORS, OFFICE, PML, shapeTree, slotShape, type Workbench } from "./workbench";
import { frame, NS, Rels, tag } from "./xml";

type Layout = { name: string; type: string; title: Placeholder; body: Placeholder };
export const LAYOUTS: Record<MasterKey, Layout> = {
  cover: { name: "表紙", type: "title", title: { type: "ctrTitle" }, body: { type: "subTitle", idx: 1 } },
  section: { name: "章の扉", type: "secHead", title: { type: "title" }, body: { type: "body", idx: 1 } },
  content: { name: "中のページ", type: "obj", title: { type: "title" }, body: { idx: 1 } },
};
const MASTER_SLOTS = { title: { type: "title" }, body: { type: "body", idx: 1 } };
const FIELD_ID = "{5B1D4C5E-7A53-4C0B-9C6E-2D7F0E6A1B21}";
export const MASTER_ID = 2147483648;
const PAGE_BOX = { w: 200, h: PAGE_NUMBER.fs * 1.5 };

export function pageNumber(id: number, theme: Theme, value: string): string {
  const style = { fs: PAGE_NUMBER.fs, c: "muted" } as const;
  const field = tag("a:fld", { id: FIELD_ID, type: "slidenum" }, runProps("a:rPr", style, theme), tag("a:t", {}, value));
  const box = { x: SLIDE_WIDTH - PAGE_NUMBER.right - PAGE_BOX.w, y: SLIDE_HEIGHT - PAGE_NUMBER.bottom - PAGE_BOX.h, ...PAGE_BOX };
  const body = tag(
    "p:txBody",
    {},
    tag("a:bodyPr", { lIns: 0, tIns: 0, rIns: 0, bIns: 0, anchor: "b" }),
    tag("a:lstStyle"),
    paragraph([field], { al: "right", line: PAGE_BOX.h }, style, theme),
  );
  return slotShape(id, "ページ番号", { type: "sldNum", idx: 12 }, frame("a:xfrm", box), body);
}

export function logo(theme: Theme, nextId: () => number, links: PartLinks): string {
  if (!theme.logo) return "";
  return drawElement({ id: "logo", t: "image", fit: "contain", alt: "ロゴ", ...theme.logo }, nextId, theme, links)?.xml ?? "";
}

const slots = (master: Pick<Master, "title" | "body">, ph: Pick<Layout, "title" | "body">, theme: Theme, nextId: () => number) => {
  const draw = (name: string, slot: Slot, at: Placeholder, heading: boolean) =>
    slotShape(nextId(), name, at, frame("a:xfrm", slot), slotBody(slot, `${name}を入力`, heading, theme));
  return [draw("見出し", master.title, ph.title, true), draw("本文", master.body, ph.body, false)];
};

function backdrop(master: Master, theme: Theme, links: PartLinks): string {
  const found = master.image ? links.picture(master.image) : null;
  if (!found) return paper(master.bg, theme);
  const fill = tag(
    "a:blipFill",
    { dpi: 0, rotWithShape: true },
    tag("a:blip", { "r:embed": found.rel }),
    coverCrop(found.picture, { x: 0, y: 0, w: SLIDE_WIDTH, h: SLIDE_HEIGHT }),
    tag("a:stretch", {}, tag("a:fillRect")),
  );
  return tag("p:bg", {}, tag("p:bgPr", {}, fill, tag("a:effectLst")));
}

export function putLayout(bench: Workbench, key: MasterKey, index: number) {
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
      shapeTree(
        ...deco,
        master.logo ? logo(theme, nextId, links) : "",
        ...slots(master, LAYOUTS[key], theme, nextId),
        master.page ? pageNumber(nextId(), theme, "‹#›") : "",
      ),
    ),
    INHERIT_COLORS,
  );
  bench.put(`ppt/slideLayouts/slideLayout${index + 1}.xml`, xml, `${PML}.slideLayout+xml`, rels);
}

export function putMaster(bench: Workbench) {
  const { theme } = bench;
  const { content } = theme.masters;
  const rels = new Rels();
  const layouts = MASTER_KEYS.map((_, i) =>
    tag("p:sldLayoutId", { id: MASTER_ID + 1 + i, "r:id": rels.add("slideLayout", `../slideLayouts/slideLayout${i + 1}.xml`) }),
  );
  rels.add("theme", "../theme/theme1.xml");
  const nextId = counter();
  const xml = tag(
    "p:sldMaster",
    NS,
    tag("p:cSld", {}, paper(content.bg, theme), shapeTree(...slots(content, MASTER_SLOTS, theme, nextId), pageNumber(nextId(), theme, "‹#›"))),
    COLOR_MAP,
    tag("p:sldLayoutIdLst", {}, ...layouts),
    tag(
      "p:txStyles",
      {},
      tag("p:titleStyle", {}, slotLevel(content.title, true, theme)),
      tag("p:bodyStyle", {}, slotLevel(content.body, false, theme)),
      tag("p:otherStyle"),
    ),
  );
  bench.put("ppt/slideMasters/slideMaster1.xml", xml, `${PML}.slideMaster+xml`, rels);
}

export function putTheme(bench: Workbench, n: number) {
  const { theme } = bench;
  const font = (face: string) => tag("a:latin", { typeface: face }) + tag("a:ea", { typeface: face }) + tag("a:cs", { typeface: "" });
  const fill = tag("a:solidFill", {}, tag("a:schemeClr", { val: "phClr" }));
  const line = (w: number) => tag("a:ln", { w }, fill);
  const effect = tag("a:effectStyle", {}, tag("a:effectLst"));
  const elements = tag(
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
  );
  bench.put(`ppt/theme/theme${n}.xml`, tag("a:theme", { "xmlns:a": NS["xmlns:a"], name: theme.name }, elements), `${OFFICE}.theme+xml`);
}
