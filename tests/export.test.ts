// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, test } from "vitest";
import { readPptx } from "@/lib/brand/pptx";
import { ICONS } from "@/lib/canvas/icons";
import { buildSlide, LAYOUT_KEYS } from "@/lib/canvas/layouts";
import { icon, shape, text } from "@/lib/canvas/parts";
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
  const { bytes, ...counts } = await buildPptx(
    { title: o.title ?? "資料", theme: o.theme ?? DEFAULT_THEME, slides },
    { motion: o.motion ?? true, notes: o.notes ?? true, now: new Date("2026-12-31T00:00:00Z") },
    o.read ?? picture,
  );
  const files = unzipSync(bytes);
  const xml = Object.fromEntries(Object.entries(files).filter(([p]) => /\.(xml|rels)$/.test(p)).map(([p, b]) => [p, strFromU8(b)]));
  return { bytes, files, xml, ...counts, first: xml["ppt/slides/slide1.xml"] };
}

const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const spids = (s: string) => [...s.matchAll(/spid="(\d+)"/g)].map((m) => m[1]);

describe("PowerPoint の中身のつじつま", () => {
  const everything = (theme: Theme) => [
    ...LAYOUT_KEYS.map((k) => ({ ...buildSlide(k, theme), notes: `話すこと ${k}` })),
    slide([
      ...MOTION_KEYS.map((k) => ({ ...shape(`${k} **12** 件`, box), an: { k, d: 0, t: 1 } })),
      { id: "i", t: "image", ...box, src: PNG, r: 12 },
      { id: "h", t: "chart", kind: "hbar", ...box, rows: [{ l: "A", v: 1200 }, { l: "B", v: 0 }], unit: "円", fs: 20, c: "accent3" },
      { id: "r", t: "ring", ...box, p: 40, fs: 20, c: "accent", an: { k: "draw", d: 0, t: 1 } },
    ], { bg: "surface" }),
  ];
  const company = async () => (await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), async () => ({ src: PNG, w: 200, h: 100 }), "架空の会社.pptx")).theme;
  test.each([
    ...BUILTIN_THEMES.map((b) => [b.theme.name, async () => b.theme] as const),
    ["会社の型", company] as const,
  ])("%s：参照する先が全部あり、番号が重ならない", async (_, read) => {
    const theme = await read();
    const { files, xml } = await make(everything(theme), { theme });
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
    const theme = await company();
    const { bytes } = await make([buildSlide("cover", theme), buildSlide("bullets", theme)], { theme });
    const again = (await readPptx(bytes, async () => ({ src: PNG, w: 200, h: 100 }), "架空の会社.pptx")).theme;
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
    const { xml, files } = await make([slide([text("見える文字", box), text("よけた下書き", aside), { id: "i", t: "image", ...aside, src: PNG }, { id: "c", t: "chart", kind: "bar", ...aside, rows: [{ l: "よけた項目", v: 1 }], unit: "", fs: 20, c: "accent" }])]);
    expect(Object.values(xml).join("")).toContain("見える文字");
    expect(Object.values(xml).join("")).not.toContain("よけた下書き");
    expect(Object.keys(files).filter((p) => /^ppt\/(media|charts|embeddings)\//.test(p))).toEqual([]);
  });

  test("外から入ってくる部品は、動きを付けたときだけ入る", async () => {
    const guest = slide([{ ...text("外から入る", { x: 1400, y: 100, w: 300, h: 80 }), role: "title", an: { k: "move", d: 3, t: 1 } }]);
    expect((await make([guest])).first).toContain("外から入る");
    expect(Object.values((await make([guest], { motion: false })).xml).join("")).not.toContain("外から入る");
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
        { id: "t", t: "table", ...box, rows: [[nasty], [""]], fs: 20, c: "ink" },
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
    expect(xml["ppt/charts/chart1.xml"]).toContain('formatCode="0.0&quot;%&quot;"');
    const sheet = strFromU8(unzipSync(files["ppt/embeddings/Microsoft_Excel_Sheet1.xlsx"])["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("<v>12.5</v>");
    expect(sheet).toContain("5月");
  });

  test("グラフの数字は、点ごとに画面と同じ桁で出す", async () => {
    const { xml } = await make([slide([{ id: "c", t: "chart", kind: "bar", ...box, rows: [1200, 12.3456, 3.001].map((v) => ({ l: "a", v })), unit: "", fs: 20, c: "accent" }])]);
    const labels = [...parse(xml["ppt/charts/chart1.xml"]).getElementsByTagName("c:dLbl")];
    expect(labels.map((l) => [l.getElementsByTagName("c:idx")[0].getAttribute("val"), l.getElementsByTagName("c:numFmt")[0].getAttribute("formatCode")])).toEqual([["1", "0.00"], ["2", "0"]]);
  });

  test("行の高さは画面と同じで、薄い箇条書きは点も薄くなる", async () => {
    const { first } = await make([slide([{ ...text("a\nb", box, { list: true, fs: 20 }), op: 0.2 }])]);
    expect(first).toContain('<a:lnSpc><a:spcPts val="2250"/></a:lnSpc>');
    expect(first).toContain('<a:buClr><a:schemeClr val="accent1"><a:alpha val="20000"/></a:schemeClr></a:buClr>');
  });

  test("傾けた表とグラフの数を返す", async () => {
    const table: El = { id: "t", t: "table", ...box, rows: [["a"]], fs: 20, c: "ink", rot: 15 };
    const { straightened } = await make([slide([table, { ...table, id: "u", rot: 360 }, { ...text("a", box), rot: 15 }])]);
    expect(straightened).toBe(1);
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
    const empty = slide(["a", "b"].map((id) => ({ ...text("", box), id, g: "g1", an })));
    expect((await make([empty])).first).not.toMatch(/<p:(grpSp|timing)>/);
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
  test("全部のアイコンが読めて、24×24 の枠に収まり、線のまま入る", async () => {
    for (const [name, paths] of Object.entries(ICONS)) {
      for (const s of paths.flatMap(parsePath)) {
        if (s.k === "Z") continue;
        for (const v of s.to) expect(v >= 0 && v <= 24, `${name} ${v}`).toBe(true);
      }
    }
    expect((await make([slide([icon("check", box)])])).first).toContain("<a:custGeom>");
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
