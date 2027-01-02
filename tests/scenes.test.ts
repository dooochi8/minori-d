// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { contrast } from "@/lib/brand/color";
import { readPptx } from "@/lib/brand/pptx";
import { buildSlide } from "@/lib/canvas/layouts";
import { motionEnd, motionFits, playingTime } from "@/lib/canvas/motion";
import { SCENE_KEYS, SCENES } from "@/lib/canvas/scenes";
import { slideSchema, type Color, type El, type Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const company = async () => (await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), async () => ({ src: PNG, w: 200, h: 100 }), "架空の会社.pptx")).theme;
const themes: (readonly [string, () => Promise<Theme>])[] = [...BUILTIN_THEMES.map(({ theme }) => [theme.name, async () => theme] as const), ["架空の会社", company]];

const hex = (c: Color, theme: Theme) => (c.startsWith("#") ? c : theme.colors[c as keyof Theme["colors"]]);
const covers = (b: El, a: El) => b.x <= a.x + 0.5 && b.y <= a.y + 0.5 && b.x + b.w >= a.x + a.w - 0.5 && b.y + b.h >= a.y + a.h - 0.5;

function backOf(els: El[], i: number, theme: Theme): Color {
  const own = els[i];
  if (own.t === "shape" && own.fill) return own.fill;
  const under = els.slice(0, i).findLast((b) => b.t === "shape" && b.fill && covers(b, own));
  return under?.t === "shape" && under.fill ? under.fill : theme.masters.content.bg;
}

describe.each(themes)("%s：動きのある場面", (_, read) => {
  test.each(SCENE_KEYS)("%s：本文の範囲に収まり、文字が読め、どの動きも似合う部品に付く", async (key) => {
    const theme = await read();
    const slide = slideSchema.parse(JSON.parse(JSON.stringify(buildSlide(key, theme))));
    const { body } = theme.masters.content;
    for (const [i, e] of slide.els.entries()) {
      expect(e.an && motionFits(e.an.k, e), `${key} ${i}`).toBe(true);
      if (e.role) continue;
      expect(e.x >= body.x - 1 && e.y >= body.y - 1 && e.x + e.w <= body.x + body.w + 1 && e.y + e.h <= body.y + body.h + 1, `${key} ${i} がはみ出している`).toBe(true);
      if (("s" in e && e.s) || (e.t === "icon" && e.n !== "cursor")) {
        expect(contrast(hex(e.c, theme), hex(backOf(slide.els, i, theme), theme)), `${key} ${i} の文字`).toBeGreaterThanOrEqual(e.t === "icon" ? 3 : 4.5);
      }
    }
  });
});

test.each(SCENE_KEYS)("%s：12 秒までに全部そろい、消える部品は、あとから出る板に隠れる", (key) => {
  const { els } = buildSlide(key, DEFAULT_THEME);
  expect(playingTime(els)).toBeLessThanOrEqual(12);
  for (const [i, e] of els.entries()) {
    if (e.an?.k !== "hold") continue;
    const end = motionEnd(e.an);
    const cover = els.slice(i + 1).find((b) => b.t === "shape" && b.fill && b.an?.k !== "hold" && covers(b, e));
    expect(cover?.an && cover.an.d >= end - 0.05, `${key} ${i}`).toBe(true);
  }
});

test("本文の範囲が小さい型や大きい型でも、比率を保って収まる", () => {
  for (const area of [{ x: 40, y: 300, w: 500, h: 380 }, { x: 0, y: 0, w: 1280, h: 720 }]) {
    const { content } = DEFAULT_THEME.masters;
    const theme: Theme = { ...DEFAULT_THEME, masters: { ...DEFAULT_THEME.masters, content: { ...content, body: { ...content.body, ...area } } } };
    for (const key of SCENE_KEYS) {
      for (const e of slideSchema.parse(buildSlide(key, theme)).els.filter((x) => !x.role)) {
        expect(e.x >= area.x - 1 && e.y >= area.y - 1 && e.x + e.w <= area.x + area.w + 1 && e.y + e.h <= area.y + area.h + 1, `${key} ${e.t}`).toBe(true);
      }
    }
  }
});

test("使いどころの説明がある", () => {
  for (const key of SCENE_KEYS) expect(SCENES[key].use).not.toBe("");
});
