// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { contrast } from "@/lib/brand/color";
import { buildSlide } from "@/lib/canvas/layouts";
import { motionEnd, motionFits, playingTime } from "@/lib/canvas/motion";
import { SCENE_KEYS, SCENES } from "@/lib/canvas/scenes";
import { slideSchema, type Color, type El, type Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";
import { hexOf } from "@/lib/export/paint";
import { companyTheme } from "./fixtures/company";

const themes: (readonly [string, () => Promise<Theme>])[] = [...BUILTIN_THEMES.map(({ theme }) => [theme.name, async () => theme] as const), ["架空の会社", companyTheme]];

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
        expect(contrast(hexOf(e.c, theme), hexOf(backOf(slide.els, i, theme), theme)), `${key} ${i} の文字`).toBeGreaterThanOrEqual(e.t === "icon" ? 3 : 4.5);
      }
    }
  });
});

test.each(SCENE_KEYS)("%s：組んだ動きのまま入り、10 秒までに全部そろう", (key) => {
  const timing = (els: El[]) => els.map((e) => e.an);
  const { els } = buildSlide(key, DEFAULT_THEME);
  expect(timing(els)).toEqual(timing(SCENES[key].build(DEFAULT_THEME).els));
  expect(playingTime(els)).toBeLessThanOrEqual(10);
});

test("消える部品は「考え中…」だけで、止まった表示では答えの板に隠れる。ほかの文字は、板に隠れない", () => {
  const gone: string[] = [];
  for (const key of SCENE_KEYS) {
    const { els } = buildSlide(key, DEFAULT_THEME);
    for (const [i, e] of els.entries()) {
      if (!("s" in e) || !e.s) continue;
      const over = els.slice(i + 1).find((b) => b.t === "shape" && b.fill && covers(b, e));
      if (e.an?.k === "hold") {
        gone.push(e.s);
        expect(over?.an && over.an.d >= motionEnd(e.an) - 0.05).toBe(true);
      } else expect(over, `${key} の「${e.s}」`).toBeUndefined();
    }
  }
  expect(gone).toEqual(["考え中…"]);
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
