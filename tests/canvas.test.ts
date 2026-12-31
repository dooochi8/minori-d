import { describe, expect, test } from "vitest";
import { autoAnimate, changeSpeed, clearAnimations, clipsOf, moveClip } from "@/lib/canvas/auto";
import { buildSlide, LAYOUT_KEYS, refit, shape, text } from "@/lib/canvas/layouts";
import { MOTION_KEYS, motionFits } from "@/lib/canvas/motion";
import { renderSlide } from "@/lib/canvas/render";
import { elementSchema, MAX_ELEMENTS, slideSchema, slideTitle, themeSchema, type SlideDoc } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";

const box = { x: 100, y: 100, w: 300, h: 80 };
const doc = (els: SlideDoc["els"]): SlideDoc => ({ id: "s1", master: "content", notes: "", els });

describe("ひな形と型", () => {
  test.each(BUILTIN_THEMES.map((b) => [b.theme.name, b.theme] as const))("%s：全部のひな形が保存できる形で、描ける", (_, theme) => {
    themeSchema.parse(theme);
    for (const key of LAYOUT_KEYS) {
      const slide = slideSchema.parse(JSON.parse(JSON.stringify(buildSlide(key, theme))));
      expect(renderSlide(slide, theme, 1)).toContain('class="cv');
      for (const e of slide.els) {
        expect(e.x >= 0 && e.y >= 0 && e.x + e.w <= 1281 && e.y + e.h <= 721, `${key} の ${e.id} がはみ出している`).toBe(true);
      }
    }
  });

  test("型を替えると、見出しだけが新しい型の場所へ移る", () => {
    const slide = buildSlide("cards", DEFAULT_THEME);
    const to = BUILTIN_THEMES[1].theme;
    const after = refit(slide, to);
    const title = after.els.find((e) => e.role === "title");
    expect([title?.x, title?.y]).toEqual([to.masters.content.title.x, to.masters.content.title.y]);
    expect(after.els.filter((e) => !e.role)).toEqual(slide.els.filter((e) => !e.role));
  });
});

describe("描く", () => {
  const evil = `<img src=x onerror="alert(1)"></style><script>alert(1)</script>`;
  test("文字は、どの部品・どの動きでもタグにならない", () => {
    for (const k of [undefined, ...MOTION_KEYS]) {
      const an = k && { k, d: 0, t: 1 };
      const html = renderSlide(doc([
        { ...text(evil + " 12", box), an },
        { ...text(evil, box), list: true, an },
        { ...shape(evil, box), an },
        { id: "t", t: "table", ...box, rows: [[evil]], fs: 20, c: "ink" },
        { id: "c", t: "chart", kind: "bar", ...box, rows: [{ l: evil.slice(0, 60), v: 1 }], unit: "<b>", fs: 20, c: "accent" },
      ]), DEFAULT_THEME);
      expect(html).not.toMatch(/<(img|script|b|\/style)[\s>]/);
    }
  });
  test("** で囲んだ所だけ強調になる", () => {
    expect(renderSlide(doc([text("ここが**大事**です", box)]), DEFAULT_THEME)).toContain("ここが<em>大事</em>です");
  });
});

describe("保存する形の検査", () => {
  const el = text("あ", box);
  test.each([
    ["色に CSS を混ぜる", { ...el, c: "red;background:url(https://example.com)" }],
    ["外の画像", { id: "i", t: "image", ...box, src: "https://example.com/a.png" }],
    ["SVG の画像", { id: "i", t: "image", ...box, src: "data:image/svg+xml;base64,PHN2Zz4=" }],
    ["id に記号", { ...el, id: 'a"><script>' }],
    ["場所が数でない", { ...el, x: Number.NaN }],
    ["知らない動き", { ...el, an: { k: "evil", d: 0, t: 1 } }],
  ])("断る：%s", (_, bad) => {
    expect(elementSchema.safeParse(bad).success).toBe(false);
  });
  test("断る：id の重なり・部品が多すぎる・書体の名前に記号", () => {
    expect(slideSchema.safeParse(doc([el, el])).success).toBe(false);
    expect(slideSchema.safeParse(doc(Array.from({ length: MAX_ELEMENTS + 1 }, (_, i) => ({ ...el, id: `e${i}` })))).success).toBe(false);
    expect(themeSchema.safeParse({ ...DEFAULT_THEME, fonts: { heading: "a';}body{", body: "Meiryo" } }).success).toBe(false);
  });
  test("目次の名前は、見出し → いちばん大きい文字 → ページ番号", () => {
    expect(slideTitle(doc([text("大", { ...box }, { fs: 90 }), text("**見出し**\n2 行目", box, { role: "title" })]), 1)).toBe("見出し 2 行目");
    expect(slideTitle(doc([text("小", box, { fs: 10 }), text("大", box, { fs: 90 })]), 1)).toBe("大");
    expect(slideTitle(doc([]), 4)).toBe("ページ 4");
  });
});

describe("おまかせの動き", () => {
  const cards = buildSlide("cards", DEFAULT_THEME);
  test("見出しが先、カードは左から順に出る", () => {
    const clips = clipsOf(autoAnimate(clearAnimations(cards)));
    expect(clips[0].label).toBe("3 つのポイント");
    const names = clips.map((c) => c.label).filter((l) => l.startsWith("ポイント"));
    expect(names).toEqual(["ポイント 1", "ポイント 2", "ポイント 3"]);
  });
  test("合わない動きは付けず、保存できる範囲に収まる", () => {
    for (const key of LAYOUT_KEYS) {
      let d = autoAnimate(buildSlide(key, DEFAULT_THEME));
      for (let i = 0; i < 30; i++) d = changeSpeed(d, 1.25);
      slideSchema.parse(d);
      for (const e of d.els) if (e.an) expect(motionFits(e.an.k, e)).toBe(true);
    }
  });
  test("順番を入れ替えられ、全部外せる", () => {
    const d = autoAnimate(clearAnimations(cards));
    const moved = clipsOf(moveClip(d, 0, 1));
    expect(moved[1].label).toBe(clipsOf(d)[0].label);
    expect(clipsOf(clearAnimations(d))).toEqual([]);
  });
});
