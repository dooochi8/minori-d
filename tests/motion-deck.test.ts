// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { gzipSync, strToU8 } from "fflate";
import { beforeAll, describe, expect, test } from "vitest";
import { contrast } from "@/lib/brand/color";
import { readPptx } from "@/lib/brand/pptx";
import { MOTION_KEYS, MOTIONS } from "@/lib/canvas/motion";
import { slideSchema, type Color, type El, type ElOf, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";
import { hexOf } from "@/lib/export/paint";
import { fitToTheme } from "@/lib/motion-deck/fit";
import { parseColor, readMotionDeck } from "@/lib/motion-deck/read";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const embed = async (src: string) => (src.startsWith("data:image/png") ? src : null);
const sample = readFileSync("tests/fixtures/sample-motion.json", "utf8");
const at = { x: 0, y: 126, w: 350, h: 200 };
const deck = (...els: unknown[]) => JSON.stringify([{ id: "s1", note: "", els }]);
const only = async (el: object) => (await readMotionDeck(deck({ id: "a", ...at, ...el }), embed)).slides[0].els[0];
const company = async (): Promise<Theme> =>
  (await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), async () => ({ src: PNG, w: 200, h: 100 }), "架空の会社.pptx")).theme;

test("見本の資料を読み、入れられないものを数える", async () => {
  const { title, slides, changes } = await readMotionDeck(sample, embed);
  expect(title).toBe("架空の会社の勉強会");
  expect(slides.map((s) => s.master)).toEqual(["cover", "content", "content", "content", "content", "section"]);
  expect(slides[0].notes).toBe("はじめのあいさつ");
  expect(changes.map((c) => c.what).toSorted()).toEqual(["動画", "画像", "知らない部品"].toSorted());
  expect(new Set(slides.flatMap((s) => s.els.map((e) => e.t)))).toEqual(new Set(["text", "shape", "table", "ring", "chart", "icon", "image"]));
  for (const s of slides) expect(slideSchema.safeParse(s).success).toBe(true);
});

test("body の文字列・圧縮した bz・並びだけの、どの形でも同じ中身になる", async () => {
  const body: string = JSON.parse(sample).body;
  const bz = Buffer.from(gzipSync(strToU8(body))).toString("base64");
  const shapes = [sample, JSON.stringify({ name: "a", bz }), body];
  const read = await Promise.all(shapes.map(async (s) => (await readMotionDeck(s, embed)).slides.map(({ els }) => els)));
  expect(read[1]).toEqual(read[0]);
  expect(read[2]).toEqual(read[0]);
});

test("枠の左上を基準にした場所を、スライド全体の場所に直す", async () => {
  expect(await only({ t: "box", s: "下書き", fs: 22, c: "#0c1a42", bg: "#fff", r: 14, ln: 1, sh: 1 })).toEqual({
    id: "e1", t: "shape", shape: "rect", x: 96, y: 190, w: 350, h: 200, s: "下書き", fs: 22, c: "#0C1A42", al: "left", fill: "#FFFFFF", r: 14, stroke: "line", sh: true,
  });
});

test("28 種の動きを、待ち時間と長さごと引き継ぐ", async () => {
  const els = MOTION_KEYS.map((k) => ({ ...at, t: k === "ken" ? "img" : k === "draw" ? "ring" : "text", s: "12 人", p: 50, src: PNG, an: { k, d: 0.5, t: 1.2, z: "linear", o: [0, 0] } }));
  const { slides, changes } = await readMotionDeck(deck(...els), embed);
  expect(changes).toEqual([]);
  expect(slides[0].els.map((e) => [e.an?.k, e.an?.d, e.an?.t])).toEqual(MOTION_KEYS.map((k) => [k, 0.5, 1.2]));
});

test("その部品に合わない動きはフェードに、長すぎる時間は上限に、知らない動きは動きなしにする", async () => {
  expect((await only({ t: "text", s: "数字なし", an: { k: "count", d: 99, t: 99 } })).an).toEqual({ k: "fade", d: 30, t: 15 });
  expect((await only({ t: "text", s: "a", an: { k: "blur" } })).an).toEqual({ k: "blur", d: 0, t: 0.7 });
  expect(MOTIONS).not.toHaveProperty("spin");
  expect((await only({ t: "text", s: "a", an: { k: "spin", d: 0, t: 1 } })).an).toBeUndefined();
});

test("同じまとまりの部品は、同じまとまりのまま", async () => {
  const els = ["row 1", "row 1", "列", 7].map((g) => ({ ...at, t: "text", s: "a", g }));
  expect((await readMotionDeck(deck(...els, { ...at, t: "text", s: "a" }), embed)).slides[0].els.map((e) => e.g)).toEqual(["g1", "g1", "g2", "g3", undefined]);
});

test("折れ線の文字の値を、数と単位に分ける。数にできない値や、そろわない単位があれば、表にして知らせる", async () => {
  expect(await only({ t: "line", rows: [["4月", "1,200人"], ["5月", "35.5人"]], fs: 22, c: "#2b4ee6" })).toMatchObject({ kind: "line", unit: "人", rows: [{ l: "4月", v: 1200 }, { l: "5月", v: 35.5 }] });
  for (const rows of [[["4月", "未定"]], [["4月", "9,800円"], ["5月", "1.2万円"]], [["4月", "▲300"]], [["4月", "¥1,200"]], [["4月", -5]], [["4月", "1（見込みを含むおおよその値）"]]]) {
    const { slides, changes } = await readMotionDeck(deck({ ...at, t: "line", rows, fs: 22 }), embed);
    expect(slides[0].els[0]).toMatchObject({ t: "table", rows: [["項目", "値"], ...rows.map((row) => row.map(String))] });
    expect(changes).toEqual([{ page: 1, what: "折れ線（表にします）" }]);
  }
});

test("部品の項目を、ひとつも落とさずに引き継ぐ", async () => {
  expect(await only({ t: "text", s: 2026, fs: 30, c: "#123", b: 1, al: "center", op: 0.4, g: "a" })).toEqual({
    id: "e1", t: "text", x: 96, y: 190, w: 350, h: 200, s: "2026", fs: 30, c: "#112233", b: true, al: "center", op: 0.4, g: "g1",
  });
  expect(await only({ t: "text", s: "札", bg: "#fff", r: 8 })).toMatchObject({ t: "shape", shape: "rect", s: "札", fill: "#FFFFFF", r: 8 });
  expect(await only({ t: "img", src: PNG, fit: 1, r: 12 })).toMatchObject({ t: "image", src: PNG, fit: "contain", r: 12 });
  expect(await only({ t: "img", src: PNG })).toMatchObject({ fit: "cover" });
  expect(await only({ t: "table", rows: [["a", 1, null]], fs: 18, c: "#2b4ee6" })).toMatchObject({ rows: [["a", "1", ""]], fs: 18, c: "#2B4EE6" });
});

test.each([
  [{ t: "box", r: 999 }, { r: 400 }], [{ t: "box", r: -1 }, { r: 0 }], [{ t: "text", s: "a", fs: 5 }, { fs: 6 }],
  [{ t: "ring", p: 120, fs: 300 }, { p: 100, fs: 200 }], [{ t: "box", x: 9000, w: -1, h: 9999 }, { x: 4000, w: 0, h: 4000 }],
])("範囲を外れた値 %j は、収まる所まで縮めて残す", async (el, kept) => expect(await only(el)).toMatchObject(kept));

test("半透明の箱は、薄さごと引き継ぐ。文字があれば、文字は薄くせずに重ねる", async () => {
  const read = async (el: object) => (await readMotionDeck(deck({ ...at, t: "box", bg: "rgba(0,0,0,.4)", ...el }), embed)).slides[0].els;
  expect(await read({ op: 0.5 })).toEqual([expect.objectContaining({ fill: "#000000", op: 0.2 })]);
  const [glass, text] = await read({ s: "文字", c: "#fff" });
  expect(glass).toMatchObject({ fill: "#000000", op: 0.4, s: "" });
  expect(text).toMatchObject({ t: "shape", fill: null, s: "文字", c: "#FFFFFF", g: glass.g });
  expect(text.op).toBeUndefined();
});

test("長い空白や括弧を並べた値でも、すぐに読み終わる", async () => {
  const start = performance.now();
  await readMotionDeck(deck({ ...at, t: "line", rows: [["a", `1${" ".repeat(20000)}x\ny`]], c: "rgb(".repeat(40000) }), embed);
  expect(performance.now() - start).toBeLessThan(500);
});

test("入らないものを、ページと種類で知らせる", async () => {
  const els = [{ t: "video" }, { t: "constructor" }, { t: "icon", n: "ない絵" }, { t: "table", rows: [] }, { t: "table", rows: [["あ".repeat(501)]] }, { t: "text", s: "a", an: { k: "spin" } }];
  const { slides, changes } = await readMotionDeck(JSON.stringify([{ els: [] }, { els: [...els.map((el) => ({ ...at, ...el })), 5] }]), embed);
  expect(changes.map((c) => c.what)).toEqual(["動画", "知らない部品", "アイコン", "表", "表", "文字の動き（動きなしにします）", "読めない部品"]);
  expect(new Set(changes.map((c) => c.page))).toEqual(new Set([2]));
  expect(slides[1].els).toHaveLength(1);
});

test("画像で 1 枚が重くなりすぎるときは、小さくし直して入れる。それでも重ければ止まる", async () => {
  const heavy = deck(...Array.from({ length: 5 }, () => ({ ...at, t: "img", src: PNG })));
  const picture = (size: number) => `data:image/png;base64,${"A".repeat(size)}`;
  const { slides } = await readMotionDeck(heavy, async (_, size) => picture(size === "small" ? 400 : 600_000));
  expect(slides[0].els.map((e) => e.t === "image" && e.src.length)).toEqual(Array(5).fill(422));
  await expect(readMotionDeck(heavy, async () => picture(600_000))).rejects.toThrow(/1 枚目の画像か台本/);
});

test.each([
  ["#abc", "#AABBCC"], ["#2b4ee6", "#2B4EE6"], ["#2b4ee680", "#95A6F2"], ["#ffffff1a", "#FFFFFF"], ["#2b4ee600", undefined], ["rgb(43, 78, 230)", "#2B4EE6"], ["rgba(0,0,0,.5)", "#808080"], ["rgb(0 0 0 / 50%)", "#808080"], ["#0008", "#777777"], ["White", "#FFFFFF"], ["rgb(a,b,c)", undefined], ["linear-gradient(#123456, #fff)", "#123456"],
  ["transparent", undefined], ["#12345", undefined], [undefined, undefined],
])("色 %s を %s と読む", (input, output) => expect(parseColor(input)).toBe(output));

test.each([
  ["JSON でない", "{", /JSON として読めません/],
  ["形が違う", '{"a":1}', /JSON ではない/],
  ["文字だけ", '"abc"', /JSON ではない/],
  ["body が壊れている", '{"body":"[{"}', /JSON として読めません/],
  ["bz が壊れている", '{"bz":"!!"}', /元に戻せません/],
  ["bz が gzip でない", '{"bz":"YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo="}', /元に戻せません/],
  ["bz がふくらみすぎる", JSON.stringify({ bz: Buffer.from(gzipSync(new Uint8Array(41 * 1024 * 1024))).toString("base64") }), /大きすぎ/],
  ["枚数がゼロ", "[]", /1 枚も/],
  ["枚数が多い", JSON.stringify(Array.from({ length: 101 }, () => ({ els: [] }))), /100 枚まで/],
  ["部品の並びがない", '[{"els":[]},{}]', /2 枚目/],
  ["部品が多い", deck(...Array.from({ length: 201 }, () => at)), /200 個/],
  ["台本が長い", JSON.stringify([{ els: [], note: "あ".repeat(20001) }]), /1 枚目の画像か台本/],
])("%sときは、理由を出して止まる", async (_, text, message) => {
  await expect(readMotionDeck(text, embed)).rejects.toThrow(message);
});

const themes = [...BUILTIN_THEMES.map((b) => [b.theme.name, async () => b.theme] as const), ["会社の型", company] as const];
const fit = (theme: Theme, matchColors: boolean, slide: Partial<SlideDoc> & { els: El[] }) =>
  fitToTheme([{ id: "s", master: "content", notes: "", ...slide }], theme, { matchColors })[0];
const words = (id: string, c: Color, more: object = {}): El => ({ id, t: "text", s: id, x: 200, y: 400, w: 300, h: 60, fs: 22, c, al: "left", ...more });
const plate = (fill: Color, more: object = {}): ElOf<"shape"> => ({ id: "plate", t: "shape", shape: "rect", s: "", x: 100, y: 200, w: 800, h: 400, fs: 20, c: "ink", al: "center", fill, ...more });
const full = { x: 0, y: 0, w: 1280, h: 720 };
const ring: El = { id: "ring", t: "ring", p: 60, x: 300, y: 250, w: 200, h: 200, fs: 30, c: "#2B4EE6" };
const chart: El = { id: "chart", t: "chart", kind: "line", rows: [{ l: "a", v: 1 }], unit: "", x: 300, y: 250, w: 400, h: 200, fs: 16, c: "#2B4EE6" };
const reads = (theme: Theme, c: Color, on: Color) => contrast(hexOf(c, theme), hexOf(on, theme));
const colorOf = (doc: SlideDoc, id: string): Color => {
  const el = doc.els.find((e) => e.id === id);
  return el && "c" in el ? el.c : "";
};

describe.each(themes.flatMap(([name, theme]) => [true, false].map((matchColors) => [name, matchColors, theme] as const)))(
  "%s（色を合わせる：%s）",
  (_, matchColors, load) => {
    let theme: Theme;
    beforeAll(async () => {
      theme = await load();
    });

    test("見本の全部が、背景に埋もれず、保存できる形になる", async () => {
      const { slides } = await readMotionDeck(sample, embed);
      for (const doc of fitToTheme(slides, theme, { matchColors })) {
        expect(slideSchema.safeParse(doc).success).toBe(true);
        for (const el of doc.els) {
          if (el.t === "shape" && el.s && el.fill) expect(reads(theme, el.c, el.fill)).toBeGreaterThanOrEqual(3);
          if (el.t === "text" && el.role === "title" && !doc.bg) expect(el.c).toBe(theme.masters[doc.master].title.c);
        }
      }
    });

    test.each(["#0C1A42", "#FFFFFF", "#2B4EE6"])("%s の箱と背景の上で、文字・表・アイコンが読める", (fill) => {
      for (const c of ["#0C1A42", "#FFFFFF", "#8A93A8"]) {
        const on: El[] = [words("a", c), { id: "b", t: "table", rows: [["a"]], x: 200, y: 300, w: 300, h: 60, fs: 20, c }, { id: "i", t: "icon", n: "check", x: 600, y: 300, w: 60, h: 60, c }];
        const boxed = fit(theme, matchColors, { els: [plate(fill), ...on] });
        const box = boxed.els[0].t === "shape" && boxed.els[0].fill;
        const plain = fit(theme, matchColors, { bg: fill, els: on });
        for (const { id } of on) {
          expect(reads(theme, colorOf(boxed, id), box || "bg")).toBeGreaterThanOrEqual(3);
          expect(reads(theme, colorOf(plain, id), plain.bg ?? theme.masters.content.bg)).toBeGreaterThanOrEqual(3);
        }
      }
    });

    test("暗い背景や写真の上の輪とグラフは、型の面の色の板を敷く", () => {
      const photo: El = { id: "photo", t: "image", src: PNG, fit: "cover", ...full };
      for (const doc of [{ bg: "#0C1A42" as Color, els: [ring, chart] }, { els: [plate("#0C1A42", full), ring, chart] }, { els: [photo, ring, chart] }]) {
        const { els } = fit(theme, matchColors, doc);
        for (const id of ["ring", "chart"]) {
          const i = els.findIndex((e) => e.id === id);
          const under = els.slice(0, i).findLast((e) => e.t !== "ring" && e.t !== "chart");
          const on = under?.t === "shape" && under.fill ? under.fill : doc.bg ?? "bg";
          expect(reads(theme, "ink", on)).toBeGreaterThanOrEqual(3);
        }
      }
    });

    test("全面の箱が背景のスライドは、並びを変えず、文字が読める", () => {
      const doc = fit(theme, matchColors, { els: [plate("#0C1A42", full), words("t", "#FFFFFF", { y: 70, fs: 40 })] });
      const back = doc.els[0].t === "shape" && doc.els[0].fill;
      expect(doc.els[1]).toMatchObject({ x: 200, y: 70, fs: 40 });
      expect(reads(theme, colorOf(doc, "t"), back || "bg")).toBeGreaterThanOrEqual(3);
    });

    test("写真に薄く重ねた箱は、元の色と薄さのまま、写真の上の文字も変えない", () => {
      const scrim = plate("#000000", { ...full, op: 0.4 });
      const doc = fit(theme, matchColors, { els: [{ id: "photo", t: "image", src: PNG, fit: "cover", ...full }, scrim, words("a", "#FFFFFF")] });
      expect(doc.els[1]).toMatchObject({ fill: "#000000", op: 0.4 });
      expect(colorOf(doc, "a")).toBe("#FFFFFF");
    });

    test("図の板は、先に置いた近くの文字を隠さず、文字ごと囲む", () => {
      const caption = words("caption", "#FFFFFF", { x: 300, y: 224, w: 200, h: 24 });
      const doc = fit(theme, matchColors, { els: [plate("#0C1A42", full), caption, ring] });
      const at = (id: string) => doc.els.findIndex((e) => e.id === id);
      const board = doc.els[at("ring-board")];
      if (board) {
        expect(at("plate")).toBeLessThan(at("ring-board"));
        expect(at("ring-board")).toBeLessThan(at("caption"));
        expect(board.y).toBeLessThanOrEqual(caption.y);
        expect(reads(theme, colorOf(doc, "caption"), "surface")).toBeGreaterThanOrEqual(3);
        expect(board.g).toBe(doc.els[at("ring")].g);
      } else expect(reads(theme, "ink", doc.els[0].t === "shape" && doc.els[0].fill || "bg")).toBeGreaterThanOrEqual(3);
      expect(slideSchema.safeParse(doc).error).toBeUndefined();
    });

    test("写真の上の文字は、元の色のまま", () => {
      const doc = fit(theme, matchColors, { els: [{ id: "photo", t: "image", src: PNG, fit: "cover", ...full }, words("a", "#FFFFFF")] });
      expect(colorOf(doc, "a")).toBe("#FFFFFF");
    });
  },
);

test("型の背景が画像のときと、大きな飾りのときも、型に合う色にする", () => {
  const { cover, content } = DEFAULT_THEME.masters;
  const withImage: Theme = { ...DEFAULT_THEME, masters: { ...DEFAULT_THEME.masters, cover: { ...cover, image: PNG } } };
  const three = [words("表題", "#FFFFFF", { fs: 60, y: 200 }), words("副題", "#FFFFFF", { fs: 30, y: 300 }), words("日付", "#FFFFFF", { fs: 20, y: 400 })];
  const { els } = fit(withImage, true, { master: "cover", els: three });
  expect(els.map((e) => "c" in e && e.c)).toEqual([cover.title.c, cover.body.c, cover.body.c]);
  const deco: Theme = { ...DEFAULT_THEME, masters: { ...DEFAULT_THEME.masters, content: { ...content, deco: [plate("ink", full)] } } };
  expect(reads(deco, colorOf(fit(deco, true, { els: [words("a", "#0C1A42")] }), "a"), "ink")).toBeGreaterThanOrEqual(3);
});

test("表紙は、いちばん大きい文字を見出しに、2 つだけなら残りを一言にする。ほかにもあれば、見出しの下の範囲に置く", () => {
  const pair = [words("一言", "#FFFFFF", { fs: 24 }), words("表題", "#FFFFFF", { fs: 60, y: 200 })];
  expect(fit(DEFAULT_THEME, true, { master: "cover", els: pair }).els.map((e) => e.role)).toEqual(["subtitle", "title"]);
  const three = fit(DEFAULT_THEME, true, { master: "cover", els: [...pair, words("日付", "#FFFFFF", { fs: 20, y: 500 })] }).els;
  expect(three.map((e) => e.role)).toEqual([undefined, "title", undefined]);
  expect(three[2].y).toBeGreaterThan(three[0].y);
});

test("下のほうの文字や小さい文字は、見出しにしない", () => {
  const { els } = fit(DEFAULT_THEME, true, { els: [words("大", "ink", { fs: 60, y: 400 }), words("小", "ink", { fs: 20, y: 70 })] });
  expect(els.map((e) => e.role)).toEqual([undefined, undefined]);
});

test("色を合わせると、数の多い色から順に型の主役の色になる。外すと元の色のまま", () => {
  const box = (id: string, fill: Color, c: Color = "#FFFFFF") => plate(fill, { id, s: "a", c });
  const els = [box("1", "#E0641A"), box("2", "#2B4EE6"), box("3", "#2448DD"), box("4", "#2B4EE6"), box("5", "#EAF0FF", "#0C1A42"), box("6", "#B0B5BC"), box("7", "#FFFFFF", "#0C1A42")];
  const fills = (matchColors: boolean) => fit(DEFAULT_THEME, matchColors, { els }).els.map((e) => e.t === "shape" && e.fill);
  expect(fills(true)).toEqual(["accent2", "accent", "accent", "accent", "soft", "line", "surface"]);
  expect(fills(false)).toEqual(els.map((e) => e.t === "shape" && e.fill));
  expect(fit(DEFAULT_THEME, true, { bg: "#FFFFFF", els }).bg).toBeUndefined();
});

test("消える図・動く図の板は、図と同じ動きをする", () => {
  const board = (an: El["an"]) => fit(DEFAULT_THEME, true, { bg: "#0C1A42", els: [{ ...ring, an }] }).els[0].an;
  expect(board({ k: "hold", d: 1, t: 2 })).toEqual({ k: "hold", d: 1, t: 2 });
  expect(board({ k: "move", d: 1, t: 2, fx: 10, fy: 0 })).toEqual({ k: "move", d: 1, t: 2, fx: 10, fy: 0 });
  expect(board({ k: "draw", d: 1, t: 2 })).toEqual({ k: "fade", d: 1, t: 0.4 });
});

test("強調の印は、強調の色が読める所だけに残す", () => {
  const marked = (bg: Color) => fit(DEFAULT_THEME, false, { bg, els: [words("**強調**", "#0C1A42")] }).els[0];
  expect(marked("#FFFFFF")).toMatchObject({ s: "**強調**" });
  expect(marked(DEFAULT_THEME.colors.accent)).toMatchObject({ s: "強調" });
});

test("見出しは型の見出しの場所に、残りは並びを保って本文の範囲に入る", async () => {
  const body: El[] = (await readMotionDeck(deck(
    { ...at, t: "text", s: "見出し", x: 0, y: 0, w: 1120, h: 60, fs: 40 },
    { ...at, t: "box", bg: "#fff", s: "左", x: 0, y: 84, w: 540, h: 520, fs: 20, r: 20 },
    { ...at, t: "box", bg: "#fff", s: "右", x: 580, y: 84, w: 540, h: 520, an: { k: "move", d: 0, t: 1, fx: 100, fy: 0 } },
  ), embed)).slides[0].els;
  const [title, left, right] = fit(DEFAULT_THEME, true, { els: body }).els;
  const { title: slot, body: area } = DEFAULT_THEME.masters.content;
  const f = area.h / 520;
  expect(title).toMatchObject({ role: "title", x: slot.x, y: slot.y, w: slot.w, fs: slot.fs });
  expect(left.x).toBeGreaterThanOrEqual(area.x);
  expect(left.y).toBeGreaterThanOrEqual(area.y);
  expect(right.y + right.h).toBeLessThanOrEqual(area.y + area.h + 0.01);
  expect(right.x - left.x).toBeCloseTo(580 * f);
  expect(right.an?.fx).toBeCloseTo(100 * f);
  expect(left.t === "shape" && [left.fs / 20, (left.r ?? 0) / 20]).toEqual([expect.closeTo(f), expect.closeTo(f)]);
});

test("本文の範囲がとても狭い型でも、文字は 6 割より小さくせず、画面の外の部品も保存できる場所に残す", () => {
  const { content } = DEFAULT_THEME.masters;
  const narrow: Theme = { ...DEFAULT_THEME, masters: { ...DEFAULT_THEME.masters, content: { ...content, body: { ...content.body, x: 60, w: 100, h: 100 } } } };
  const doc = fit(narrow, true, { els: [words("title", "ink", { y: 70, fs: 40 }), words("body", "ink", { x: 900 }), words("outside", "ink", { x: -3000 })] });
  expect(doc.els[1]).toMatchObject({ fs: expect.closeTo(22 * 0.6) });
  expect(slideSchema.safeParse(doc).error).toBeUndefined();
});
