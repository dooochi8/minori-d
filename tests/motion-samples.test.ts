import { describe, expect, test } from "vitest";
import { CANVAS_CSS } from "@/lib/canvas/css";
import { buildSlide, LAYOUT_KEYS } from "@/lib/canvas/layouts";
import { icon, shape, text } from "@/lib/canvas/parts";
import { MOTION_KEYS, motionFits, playingTime, suitedMotions } from "@/lib/canvas/motion";
import { renderCard } from "@/lib/canvas/render";
import { motionSample, SAMPLE_SIZE } from "@/lib/canvas/samples";
import { elementSchema } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";

const box = { x: 0, y: 0, w: 300, h: 80 };

describe("動きの例", () => {
  test.each(MOTION_KEYS)("%s：その動きだけが付いた例があり、舞台からはみ出さず、くり返しを待たせない", (kind) => {
    const els = motionSample(kind);
    for (const e of els) elementSchema.parse(e);
    const moving = els.filter((e) => e.an);
    expect(moving.length).toBeGreaterThan(0);
    for (const e of moving) expect([e.an?.k, motionFits(kind, e)]).toEqual([kind, true]);
    for (const e of els) expect(e.x >= 0 && e.y >= 0 && e.x + e.w <= SAMPLE_SIZE.w && e.y + e.h <= SAMPLE_SIZE.h, e.id).toBe(true);
    expect(playingTime(els)).toBeLessThan(10);
  });

  test("資料と同じ描き方で、型の色を使う", () => {
    for (const { theme } of BUILTIN_THEMES) {
      const html = renderCard(motionSample("pop"), theme, SAMPLE_SIZE);
      expect(html).toContain("m-pop");
      expect(html).toContain(theme.colors.accent);
      expect(html).toContain("width:320px;height:180px");
    }
  });
});

test("矢印は、見えてくる途中でも矢印の形のまま", () => {
  for (const k of ["wipe", "rise"]) expect(CANVAS_CSS).toContain(`.dd-animate .arrow.m-${k}{animation-name:m-${k}-arrow}`);
});

describe("おすすめの動き", () => {
  test("ひな形のどの部品にも、付けられる動きだけを 2 つ以上すすめる", () => {
    for (const el of LAYOUT_KEYS.flatMap((key) => buildSlide(key, DEFAULT_THEME).els)) {
      const kinds = suitedMotions([el]);
      expect(kinds.length, `${el.t} ${el.id}`).toBeGreaterThanOrEqual(2);
      expect(kinds.every((k) => motionFits(k, el))).toBe(true);
    }
  });

  test.each(["1,200人", "35%", "**35%** 減", "約3.5倍", "365日"])("「%s」は数字として数える", (s) => {
    expect(suitedMotions([text(s, box, { fs: 60 })])[0]).toBe("count");
  });

  test.each(["2027年の進め方を決める", "第3章", "(1) 概要", "Q3", "A4 用紙"])("「%s」は数字として数えない", (s) => {
    expect(suitedMotions([text(s, box, { fs: 60 })])).not.toContain("count");
  });

  test("形に合わせて変わる", () => {
    expect(suitedMotions([shape("次へ", box, { shape: "arrow" })])[0]).toBe("wipe");
    expect(suitedMotions([icon("cursor", box)])[0]).toBe("move");
    expect(suitedMotions([icon("check", box)])[0]).toBe("draw");
  });

  test("まとめて選ぶと、それぞれに合う動きを合わせ、順番に当てるスポットライトも出す", () => {
    const card = [shape("", box), text("説明", box)];
    expect(suitedMotions(card)).toEqual(expect.arrayContaining(["pop", "mark", "spot"]));
    expect(suitedMotions(card).filter((k) => k === "up")).toHaveLength(1);
    expect(suitedMotions(card.slice(0, 1))).not.toContain("spot");
    expect(suitedMotions([])).toEqual([]);
  });
});
