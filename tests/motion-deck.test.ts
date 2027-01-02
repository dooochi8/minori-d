// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { gzipSync, strToU8 } from "fflate";
import { expect, test } from "vitest";
import { contrast } from "@/lib/brand/color";
import { readPptx } from "@/lib/brand/pptx";
import { MOTION_KEYS, MOTIONS } from "@/lib/canvas/motion";
import { slideSchema, type Color, type ColorToken, type El, type Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";
import { fitToTheme } from "@/lib/motion-deck/fit";
import { hexOf, readMotionDeck } from "@/lib/motion-deck/read";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const embed = async (src: string) => (src.startsWith("data:image/png") ? src : null);
const sample = readFileSync("tests/fixtures/sample-motion.json", "utf8");
const at = { x: 0, y: 126, w: 350, h: 200 };
const deck = (...els: unknown[]) => JSON.stringify([{ id: "s1", note: "", els }]);
const only = async (el: object) => (await readMotionDeck(deck({ id: "a", ...at, ...el }), embed)).slides[0].els[0];
const company = async (): Promise<Theme> =>
  (await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), async () => ({ src: PNG, w: 200, h: 100 }), "架空の会社.pptx")).theme;

test("見本の資料を読み、入れられないものを数える", async () => {
  const { title, slides, dropped } = await readMotionDeck(sample, embed);
  expect(title).toBe("架空の会社の勉強会");
  expect(slides.map((s) => s.master)).toEqual(["cover", "content", "content", "content", "content", "section"]);
  expect(slides[0].notes).toBe("はじめのあいさつ");
  expect(dropped).toEqual({ videos: 1, pictures: 1, others: 1 });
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
  const { slides, dropped } = await readMotionDeck(deck(...els), embed);
  expect(dropped).toEqual({ videos: 0, pictures: 0, others: 0 });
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

test("折れ線の文字の値を、数と単位に分ける。数のない値があれば入れない", async () => {
  expect(await only({ t: "line", rows: [["4月", "1,200人"], ["5月", "35.5人"]], fs: 22, c: "#2b4ee6" })).toMatchObject({ kind: "line", unit: "人", rows: [{ l: "4月", v: 1200 }, { l: "5月", v: 35.5 }] });
  const { dropped, slides } = await readMotionDeck(deck({ ...at, t: "line", rows: [["4月", "未定"]], fs: 22 }), embed);
  expect([dropped.others, slides[0].els]).toEqual([1, []]);
});

test.each([
  ["#abc", "#AABBCC"], ["#2b4ee6", "#2B4EE6"], ["#2b4ee680", "#2B4EE6"], ["linear-gradient(#123456, #fff)", "#123456"],
  ["transparent", undefined], ["#12345", undefined], [undefined, undefined],
])("色 %s を %s と読む", (input, output) => expect(hexOf(input)).toBe(output));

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

const hex = (theme: Theme, c: Color) => (c.startsWith("#") ? c : theme.colors[c as ColorToken]);
const themes = [...BUILTIN_THEMES.map((b) => [b.theme.name, async () => b.theme] as const), ["会社の型", company] as const];

test.each(themes.flatMap(([name, theme]) => [true, false].map((matchColors) => [name, matchColors, theme] as const)))(
  "%s（色を合わせる：%s）で、文字が背景に埋もれず、保存できる形になる",
  async (_, matchColors, read) => {
    const theme = await read();
    const { slides } = await readMotionDeck(sample, embed);
    const fitted = fitToTheme(slides, theme, { matchColors });
    expect(fitted.map((s) => s.els.length)).toEqual(slides.map((s) => s.els.length));
    for (const doc of fitted) {
      expect(slideSchema.safeParse(doc).success).toBe(true);
      for (const el of doc.els) {
        if (el.t === "shape" && el.s && el.fill) expect(contrast(hex(theme, el.c), hex(theme, el.fill))).toBeGreaterThanOrEqual(2.5);
        if (el.t === "text" && el.role === "title") {
          if (doc.bg) expect(contrast(hex(theme, el.c), hex(theme, doc.bg))).toBeGreaterThanOrEqual(2.5);
          else expect(el.c).toBe(theme.masters[doc.master].title.c);
        }
      }
    }
  },
);

test("色を合わせると、よく使う色から順に型の主役の色になる。外すと元の色のまま", async () => {
  const blue = { ...at, t: "box", bg: "#2b4ee6", s: "a", c: "#fff" };
  const { slides } = await readMotionDeck(deck({ ...blue }, { ...blue, y: 340, bg: "#2448dd" }, { ...blue, x: 400, bg: "#e0641a" }, { ...blue, x: 800, bg: "#eaf0ff", c: "#0c1a42" }), embed);
  const fills = (matchColors: boolean) => fitToTheme(slides, DEFAULT_THEME, { matchColors })[0].els.map((e) => e.t === "shape" && [e.fill, e.c]);
  expect(fills(true)).toEqual([["accent", "onAccent"], ["accent", "onAccent"], ["accent2", expect.any(String)], ["soft", "ink"]]);
  expect(fills(false)).toEqual([["#2B4EE6", "#FFFFFF"], ["#2448DD", "#FFFFFF"], ["#E0641A", "#FFFFFF"], ["#EAF0FF", "#0C1A42"]]);
});

test("見出しは型の見出しの場所に、残りは並びを保って本文の範囲に入る", async () => {
  const body: El[] = (await readMotionDeck(deck(
    { ...at, t: "text", s: "見出し", x: 0, y: 0, w: 1120, h: 60, fs: 40 },
    { ...at, t: "box", bg: "#fff", s: "左", x: 0, y: 84, w: 540, h: 520 },
    { ...at, t: "box", bg: "#fff", s: "右", x: 580, y: 84, w: 540, h: 520, an: { k: "move", d: 0, t: 1, fx: 100, fy: 0 } },
  ), embed)).slides[0].els;
  const [title, left, right] = fitToTheme([{ id: "s", master: "content", notes: "", els: body }], DEFAULT_THEME, { matchColors: true })[0].els;
  const { title: slot, body: area } = DEFAULT_THEME.masters.content;
  expect(title).toMatchObject({ role: "title", x: slot.x, y: slot.y, w: slot.w, fs: slot.fs });
  expect(left.x).toBeGreaterThanOrEqual(area.x);
  expect(left.y).toBeGreaterThanOrEqual(area.y);
  expect(right.y + right.h).toBeLessThanOrEqual(area.y + area.h + 0.01);
  expect(right.x - left.x).toBeCloseTo(580 * (area.h / 520));
  expect(right.an?.fx).toBeCloseTo(100 * (area.h / 520));
});
