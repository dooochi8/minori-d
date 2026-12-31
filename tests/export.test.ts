// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, test } from "vitest";
import { readPptx } from "@/lib/brand/pptx";
import { ICONS } from "@/lib/canvas/icons";
import { buildSlide, icon, LAYOUT_KEYS, shape, text } from "@/lib/canvas/layouts";
import { MOTION_KEYS } from "@/lib/canvas/motion";
import type { El, SlideDoc, Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";
import { parsePath } from "@/lib/export/path";
import { buildPptx, pptxName, type ReadPicture } from "@/lib/export/pptx";

const box = { x: 100, y: 100, w: 300, h: 80 };
const slide = (els: El[], more: Partial<SlideDoc> = {}): SlideDoc => ({ id: "s1", master: "content", notes: "", els, ...more });
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const picture: ReadPicture = async () => ({ bytes: new Uint8Array([1, 2, 3]), ext: "png", w: 200, h: 100 });

async function make(slides: SlideDoc[], o: { theme?: Theme; motion?: boolean; notes?: boolean; read?: ReadPicture; title?: string } = {}) {
  const { bytes, missingPictures } = await buildPptx(
    { title: o.title ?? "資料", theme: o.theme ?? DEFAULT_THEME, slides },
    { motion: o.motion ?? true, notes: o.notes ?? true, now: new Date("2026-12-31T00:00:00Z") },
    o.read ?? picture,
  );
  const files = unzipSync(bytes);
  const xml = Object.fromEntries(Object.entries(files).filter(([p]) => /\.(xml|rels)$/.test(p)).map(([p, b]) => [p, strFromU8(b)]));
  return { bytes, files, xml, missingPictures, first: xml["ppt/slides/slide1.xml"] };
}

const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const spids = (s: string) => [...s.matchAll(/spid="(\d+)"/g)].map((m) => m[1]);

describe("PowerPoint の中身のつじつま", () => {
  const everything = [
    ...LAYOUT_KEYS.map((k) => ({ ...buildSlide(k, DEFAULT_THEME), notes: `話すこと ${k}` })),
    slide([
      ...MOTION_KEYS.map((k) => ({ ...shape(`${k} **12** 件`, box), an: { k, d: 0, t: 1 } })),
      { id: "i", t: "image", ...box, src: PNG, r: 12 },
      { id: "r", t: "ring", ...box, p: 40, fs: 20, c: "accent", an: { k: "draw", d: 0, t: 1 } },
    ], { bg: "surface" }),
  ];
  test.each(BUILTIN_THEMES.map((b) => [b.theme.name, b.theme] as const))("%s：参照する先が全部あり、番号が重ならない", async (_, theme) => {
    const { files, xml } = await make(everything, { theme });
    for (const [path, body] of Object.entries(xml)) expect(parse(body).getElementsByTagName("parsererror"), path).toHaveLength(0);
    const overrides = [...xml["[Content_Types].xml"].matchAll(/PartName="\/([^"]+)"/g)].map((m) => m[1]);
    for (const path of overrides) expect(files, path).toHaveProperty([path]);
    for (const [path, body] of Object.entries(xml).filter(([p]) => p.endsWith(".rels"))) {
      const folder = path.replace(/_rels\/[^/]+$/, "");
      for (const [, target] of body.matchAll(/Target="([^"]+)"/g)) {
        expect(files, `${path} の ${target}`).toHaveProperty([new URL(target, `http://x/${folder}`).pathname.slice(1)]);
      }
    }
    for (const [path, body] of Object.entries(xml).filter(([p]) => /slides\/slide\d+\.xml$/.test(p))) {
      const ids = [...body.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, path).toBe(ids.length);
      for (const id of spids(body)) expect(ids, path).toContain(id);
    }
  });

  test("会社の型で書き出したファイルを読み直すと、同じ型に戻る", async () => {
    const raster = async () => ({ src: PNG, w: 200, h: 100 });
    const { theme } = await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), raster, "架空の会社.pptx");
    const { bytes } = await make([buildSlide("cover", theme), buildSlide("bullets", theme)], { theme });
    const again = (await readPptx(bytes, raster, "架空の会社.pptx")).theme;
    expect(again.colors).toMatchObject({ bg: theme.colors.bg, ink: theme.colors.ink, accent: theme.colors.accent, accent2: theme.colors.accent2 });
    expect(again.fonts).toEqual(theme.fonts);
    for (const key of ["cover", "content"] as const) {
      const [now, was] = [again.masters[key].title, theme.masters[key].title];
      expect([now.x, now.y, now.w, now.h, now.fs].map(Math.round)).toEqual([was.x, was.y, was.w, was.h, was.fs].map(Math.round));
    }
  });
});

describe("書き出す中身", () => {
  test("枠の外によけた下書きは、ファイルのどこにも入らない", async () => {
    const aside = { x: 1400, y: 100, w: 300, h: 80 };
    const { xml, files } = await make([slide([text("見える文字", box), text("よけた下書き", aside), { id: "i", t: "image", ...aside, src: PNG }])]);
    expect(Object.values(xml).join("")).toContain("見える文字");
    expect(Object.values(xml).join("")).not.toContain("よけた下書き");
    expect(Object.keys(files).filter((p) => p.startsWith("ppt/media/"))).toEqual([]);
  });

  test("台本は、入れると決めたときだけノートに入る", async () => {
    const said = slide([text("本文", box)], { notes: "ここだけの話\n二行目" });
    const withNotes = await make([said]);
    expect(withNotes.xml["ppt/notesSlides/notesSlide1.xml"]).toContain("ここだけの話");
    const without = await make([said], { notes: false });
    expect(Object.values(without.xml).join("")).not.toContain("ここだけの話");
    expect(Object.keys(without.files).some((p) => p.includes("notes"))).toBe(false);
  });

  test("記号・制御文字・壊れた絵文字を含む文字でも、読める XML になる", async () => {
    const nasty = `<a:t>&"'\u0000\u0008\uD83D</a:t>`;
    const { xml, first } = await make([
      slide([
        text(nasty, box),
        { id: "t", t: "table", ...box, rows: [[nasty], []].map((r) => (r.length ? r : [""])), fs: 20, c: "ink" },
        { id: "c", t: "chart", kind: "bar", ...box, rows: [{ l: nasty, v: 1 }], unit: `"<&\\`, fs: 20, c: "accent" },
      ], { notes: nasty }),
    ], { title: nasty });
    for (const [path, body] of Object.entries(xml)) expect(parse(body).getElementsByTagName("parsererror"), path).toHaveLength(0);
    expect(parse(first).getElementsByTagName("a:t")[0].textContent).toBe(`<a:t>&"'\uFFFD</a:t>`);
  });

  test("文字・表・グラフは、直せる部品として入る", async () => {
    const { files, first, xml } = await make([
      slide([
        { ...text("売上の見通し", box), role: "title" },
        text("一つ目\n二つ目", box, { list: true }),
        { id: "t", t: "table", ...box, rows: [["項目", "値"], ["費用"]], fs: 20, c: "ink" },
        { id: "c", t: "chart", kind: "line", ...box, rows: [{ l: "4月", v: 12.5 }, { l: "5月", v: 30 }], unit: "%", fs: 20, c: "accent" },
      ]),
    ]);
    const root = parse(first);
    expect(first).toContain('<p:ph type="title"/>');
    expect(first.match(/<a:buChar /g)).toHaveLength(2);
    expect(root.getElementsByTagName("a:tc")).toHaveLength(4);
    expect(xml["ppt/charts/chart1.xml"]).toContain('formatCode="General&quot;%&quot;"');
    const sheet = strFromU8(unzipSync(files["ppt/embeddings/Microsoft_Excel_Sheet1.xlsx"])["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("<v>12.5</v>");
    expect(sheet).toContain("5月");
  });

  test("動きを付けないときは、動きも、波紋の部品も入らない", async () => {
    const parts = slide([
      { ...text("動く文字", box), an: { k: "up", d: 0.5, t: 0.7 } },
      { ...shape("波紋", box), an: { k: "ripple", d: 0, t: 1 } },
    ]);
    const still = await make([parts], { motion: false });
    expect(still.first).not.toContain("p:timing");
    expect(still.first).not.toContain("波紋");
    const moving = await make([parts]);
    expect(moving.first).toContain('<p:cond delay="500"/>');
    expect(new Set(spids(moving.first)).size).toBe(2);
  });

  test("同じ動きのまとまりだけを、PowerPoint のグループにする", async () => {
    const an = { k: "up", d: 0, t: 1 } as const;
    const pair = (other: El["an"]) => slide([{ ...shape("", box), g: "g1", an }, { ...text("中の文字", box), g: "g1", an: other }]);
    expect((await make([pair(an)])).first).toContain("<p:grpSp>");
    expect((await make([pair({ k: "count", d: 0, t: 1 })])).first).not.toContain("<p:grpSp>");
  });

  test("読めない画像は飛ばして、枚数を返す。同じ画像は 1 つだけ入れる", async () => {
    const twice = [slide([{ id: "a", t: "image", ...box, src: PNG }, { id: "b", t: "image", ...box, src: PNG, fit: "contain" }])];
    const good = await make(twice);
    expect(Object.keys(good.files).filter((p) => p.startsWith("ppt/media/"))).toHaveLength(1);
    expect(good.first).toContain("<a:srcRect t=");
    const bad = await make(twice, { read: async () => null });
    expect(bad.missingPictures).toBe(1);
    expect(bad.first).not.toContain("<p:pic>");
  });

  test("ファイル名に使えない文字を置きかえる", () => {
    expect(pptxName('A/B: "春"?')).toBe("A_B_ _春__.pptx");
    expect(pptxName("  ")).toBe("資料.pptx");
  });
});

describe("アイコンの線", () => {
  test("全部のアイコンが読めて、24×24 の枠に収まる", () => {
    for (const [name, paths] of Object.entries(ICONS)) {
      for (const s of paths.flatMap(parsePath)) {
        if (s.k === "Z") continue;
        for (const v of s.to) expect(v >= 0 && v <= 24, `${name} ${v}`).toBe(true);
      }
    }
    expect(icon("check", box).t).toBe("icon");
  });
  test("円弧は、円の上を通る曲線になる", () => {
    const curves = parsePath("M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16").filter((s) => s.k === "C");
    expect(curves).toHaveLength(4);
    for (const { to } of curves) expect(Math.hypot(to[0] - 12, to[1] - 12)).toBeCloseTo(8, 6);
    expect(curves[0].to[0]).toBeCloseTo(4, 6);
  });
  test("読めない線は断る", () => {
    expect(() => parsePath("M1 2 Q3 4 5 6")).toThrow();
  });
});
