import { describe, expect, test } from "vitest";
import { autoAnimate, changeSpeed, clearAnimations, clipsOf, moveClip } from "@/lib/canvas/auto";
import { buildSlide, LAYOUT_KEYS, refit } from "@/lib/canvas/layouts";
import { shape, text } from "@/lib/canvas/parts";
import { MOTION_CSS, MOTION_KEYS, motionEnd, motionFits } from "@/lib/canvas/motion";
import { inFrame, slideHeading } from "@/lib/canvas/frame";
import { CANVAS_OPEN } from "@/lib/canvas/css";
import { renderSlide } from "@/lib/canvas/render";
import { elementSchema, MAX_ELEMENTS, slideSchema, MAX_TEXT, themeSchema, withinLimits, type SlideDoc } from "@/lib/canvas/schema";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";

const box = { x: 100, y: 100, w: 300, h: 80 };
const doc = (els: SlideDoc["els"]): SlideDoc => ({ id: "s1", master: "content", notes: "", els });

describe("ひな形と型", () => {
  test.each(BUILTIN_THEMES.map((b) => [b.theme.name, b.theme] as const))("%s：全部のひな形が保存できる形で、描ける", (_, theme) => {
    themeSchema.parse(theme);
    for (const key of LAYOUT_KEYS) {
      const slide = slideSchema.parse(JSON.parse(JSON.stringify(buildSlide(key, theme))));
      expect(renderSlide(slide, theme, 1)).toMatch(new RegExp(`^${CANVAS_OPEN}`));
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
  test("枠の外によけた部品は、発表・共有の HTML にも目次にも出ない。編集画面には出る", () => {
    const aside = doc([
      text("下書きのメモ", { x: 1300, y: 100, w: 300, h: 80 }, { fs: 90 }),
      text("見える文字", box),
      { ...text("外から入る", { x: -400, y: 100, w: 300, h: 80 }), an: { k: "move", d: 0, t: 1 } },
      text("はみ出して見える", { x: 100, y: -60, w: 40, h: 50 }),
      { ...text("回すと入る", { x: 1290, y: 100, w: 300, h: 20 }), rot: 90 },
    ]);
    const html = renderSlide(aside, DEFAULT_THEME);
    expect(html).not.toContain("下書きのメモ");
    for (const s of ["見える文字", "外から入る", "はみ出して見える"]) expect(html).toContain(s);
    expect(renderSlide(aside, DEFAULT_THEME, 1, { editing: true })).toContain("下書きのメモ");
    expect(slideHeading(aside)).not.toBe("下書きのメモ");
  });
  test.each([
    ["すぐ下の、上そろえの文字", text("下書き", { x: 100, y: 740, w: 400, h: 72 }), false],
    ["すぐ下の、箱より長い文字", text("あ".repeat(60), { x: 100, y: 735, w: 200, h: 10 }), false],
    ["すぐ上の、下そろえの長い文字", text("あ".repeat(60), { x: 100, y: -60, w: 200, h: 50 }, { va: "bottom" }), false],
    ["上からあふれて入る表", { id: "t", t: "table" as const, x: 100, y: -120, w: 600, h: 100, fs: 20, c: "ink" as const, rows: Array.from({ length: 12 }, () => ["あ"]) }, true],
    ["回して、あふれた分が入る文字", { ...text("あ".repeat(80), { x: 1700, y: 100, w: 100, h: 50 }), rot: 90 }, true],
  ])("枠の中か：%s", (_, el, want) => expect(inFrame(el)).toBe(want));
  test("動きを切ったとき（dd-animate がないとき）、「出て消える」の部品は隠れない", () => {
    expect(MOTION_CSS).not.toMatch(/(^|[},\n])\.m-hold[^{]*\{[^}]*opacity:0/);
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
  test("場所・大きさ・文字の長さは、保存できる範囲に収める。収まっているスライドは変えない", () => {
    const far = doc([{ ...el, x: 9000, y: -9000, h: 99999, s: "あ".repeat(MAX_TEXT + 1) }]);
    expect(slideSchema.safeParse(far).success).toBe(false);
    expect(slideSchema.safeParse(withinLimits(far)).success).toBe(true);
    const fine = doc([el]);
    expect(withinLimits(fine)).toBe(fine);
  });
  test("目次の名前は、見出し → いちばん大きい文字。なければ空", () => {
    expect(slideHeading(doc([text("大", { ...box }, { fs: 90 }), text("**見出し**\n2 行目", box, { role: "title" })]))).toBe("見出し 2 行目");
    expect(slideHeading(doc([text("小", box, { fs: 10 }), text("大", box, { fs: 90 })]))).toBe("大");
    expect(slideHeading(doc([]))).toBe("");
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
  test("部品がとても多くても、保存できる範囲に収まり、順番がつぶれない", () => {
    const rows = Array.from({ length: MAX_ELEMENTS }, (_, i) => text(`${i}`, { x: 0, y: i * 20, w: 100, h: 10 }));
    const d = slideSchema.parse(autoAnimate(doc(rows)));
    const delays = d.els.flatMap((e) => (e.an ? [e.an.d] : []));
    expect(new Set(delays).size).toBe(MAX_ELEMENTS);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
  });
  test("繰り返す動きは、繰り返し終わるまでを長さとする", () => {
    expect(motionEnd({ k: "fade", d: 1, t: 0.7 })).toBeCloseTo(1.7);
    expect(motionEnd({ k: "float", d: 1, t: 0.7 })).toBeCloseTo(1.7 + 2.6 * 3);
    expect(motionEnd({ k: "ken", d: 1, t: 0.7 })).toBeCloseTo(7);
  });
  test("順番を入れ替えられ、全部外せる", () => {
    const d = autoAnimate(clearAnimations(cards));
    const moved = clipsOf(moveClip(d, 0, 1));
    expect(moved[1].label).toBe(clipsOf(d)[0].label);
    expect(clipsOf(clearAnimations(d))).toEqual([]);
  });

  test("順番を替えても、同時に出るほかの部品はそろったまま", () => {
    const d = doc([0.5, 0.5, 0.5, 1].map((at, i) => ({ ...text(`${i}`, box), an: { k: "up", d: at, t: 0.7 } })));
    const delays = (x: SlideDoc) => x.els.map((e) => e.an?.d);
    expect(delays(moveClip(d, 3, 2))).toEqual([0.5, 0.5, 1, 0.5]);
    expect(delays(moveClip(d, 2, 1))).toEqual([0.5, 0.7, 0.5, 1.2]);
  });
});
