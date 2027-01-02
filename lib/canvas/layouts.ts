/**
 * スライドのひな形。型（Theme）の見出しと本文の場所から組むので、会社の型を当てると、その場所・大きさで作られる。
 */
import { autoAnimate } from "./auto";
import { columns, fromSlot, heading, icon, lead, pick, shape, size, text, type Box } from "./parts";
import { SCENES } from "./scenes";
import { newId, type El, type MasterKey, type SlideDoc, type Theme } from "./schema";

export type Layout = {
  name: string;
  group: string;
  use: string;
  timed?: true;
  build: (theme: Theme) => { master: MasterKey; els: El[] };
};
const content = (title: string, build: (area: Box, theme: Theme) => El[]) => (theme: Theme) => ({
  master: "content" as const,
  els: [heading(theme, "content", title), ...build(pick(theme.masters.content.body), theme)],
});

export const LAYOUTS = {
  cover: {
    name: "表紙", group: "はじめ・区切り", use: "資料の 1 枚目。名前と日付を置く",
    build: (th) => ({ master: "cover", els: [heading(th, "cover", "資料のタイトル"), lead(th, "cover", "サブタイトルや日付")] }),
  },
  section: {
    name: "章の扉", group: "はじめ・区切り", use: "話が変わる所で、ひと区切り付ける",
    build: (th) => ({ master: "section", els: [heading(th, "section", "章のタイトル"), lead(th, "section", "この章で話すこと")] }),
  },
  message: {
    name: "ひとこと", group: "はじめ・区切り", use: "1 枚に 1 つだけ、伝えたいことを大きく置く",
    build: content("いちばん伝えたいこと", (a) => [
      text("ここに **大事なひとこと** を書きます", { ...a, h: a.h * 0.8 }, { fs: 52, b: true, al: "center", va: "middle", font: "heading" }),
    ]),
  },
  ...SCENES,
  bullets: {
    name: "箇条書き", group: "文章", use: "要点を 3〜5 個ならべる",
    build: content("見出し", (a, th) => [
      text("1 つ目のポイント\n2 つ目のポイント\n3 つ目のポイント", a, { ...fromSlot(th.masters.content.body), fs: size(th) + 2, list: true }),
    ]),
  },
  twoCols: {
    name: "2 つを比べる", group: "文章", use: "いままでとこれから、A と B の違いを見せる",
    build: content("2 つを比べる", (a, th) =>
      columns({ ...a, h: Math.min(a.h, 420) }, 2, 32).flatMap((b, i) => {
        const g = newId("g");
        return [
          { ...shape("", b, { fill: i ? "soft" : "surface", sh: i ? undefined : true, r: 24 }), g },
          { ...text(i ? "これから" : "いままで", { x: b.x + 32, y: b.y + 28, w: b.w - 64, h: 44 }, { fs: 30, b: true, c: i ? "accent" : "muted", font: "heading" }), g },
          { ...text("変わること 1\n変わること 2\n変わること 3", { x: b.x + 32, y: b.y + 92, w: b.w - 64, h: b.h - 120 }, { fs: size(th), list: true }), g },
        ];
      }),
    ),
  },
  imageText: {
    name: "画像と文章", group: "文章", use: "画面や写真を、説明と並べる",
    build: content("画像と文章", (a, th) => {
      const [l, r] = columns(a, 2, 40);
      return [
        shape("画像を足して、\nここに置きます", l, { fill: "soft", c: "muted", fs: 20, r: 24 }),
        text("画像の説明を書きます。\n**大事な所** は、アスタリスク 2 つで囲むと色が付きます。", r, { fs: size(th), va: "middle" }),
      ];
    }),
  },
  cards: {
    name: "カード 3 つ", group: "図", use: "同じ重さの要点を、アイコンつきで並べる",
    build: content("3 つのポイント", (a, th) =>
      columns({ ...a, h: Math.min(a.h, 380) }, 3, 28).flatMap((b, i) => {
        const g = newId("g");
        return [
          { ...shape("", b, { sh: true, r: 28 }), g },
          { ...icon((["bulb", "users", "chart"] as const)[i], { x: b.x + 32, y: b.y + 32, w: 60, h: 60 }), g },
          { ...text(`ポイント ${i + 1}`, { x: b.x + 32, y: b.y + 116, w: b.w - 64, h: 44 }, { fs: 28, b: true, font: "heading" }), g },
          { ...text("説明を短く書きます。", { x: b.x + 32, y: b.y + 172, w: b.w - 64, h: b.h - 200 }, { fs: Math.min(size(th), 22), c: "muted" }), g },
        ];
      }),
    ),
  },
  steps: {
    name: "手順", group: "図", use: "進める順番を、左から右へ見せる",
    build: content("進め方", (a, th) =>
      columns({ ...a, h: Math.min(a.h, 360) }, 4, 12).flatMap((b, i) => [
        shape(`STEP ${i + 1}`, { ...b, h: 84 }, { shape: "arrow", fill: i === 3 ? "accent" : "soft", c: i === 3 ? "onAccent" : "ink", b: true, fs: 24, r: 0 }),
        text("やることを書く", { x: b.x + 8, y: b.y + 108, w: b.w - 32, h: b.h - 120 }, { fs: Math.min(size(th), 22) }),
      ]),
    ),
  },
  numbers: {
    name: "数字 3 つ", group: "数字", use: "結果の数字を大きく見せる",
    build: content("数字で見る", (a) =>
      columns({ ...a, h: Math.min(a.h, 320) }, 3, 28).flatMap((b, i) => {
        const g = newId("g");
        return [
          { ...shape("", b, { sh: true, r: 28 }), g },
          { ...text(["1,200人", "35%", "3.5倍"][i], { x: b.x + 16, y: b.y + 64, w: b.w - 32, h: 96 }, { fs: 68, b: true, al: "center", va: "middle", c: "accent", font: "heading" }), g },
          { ...text(["利用者", "減った時間", "問い合わせ"][i], { x: b.x + 24, y: b.y + 192, w: b.w - 48, h: 60 }, { fs: 24, al: "center", c: "muted" }), g },
        ];
      }),
    ),
  },
  barChart: {
    name: "棒グラフ", group: "数字", use: "量の大小や、月ごとの変化を比べる",
    build: content("棒グラフ", (a) => [
      { id: newId(), t: "chart", kind: "bar", ...a, fs: 22, c: "accent", unit: "件", rows: [{ l: "4月", v: 20 }, { l: "5月", v: 35 }, { l: "6月", v: 48 }, { l: "7月", v: 62 }] },
    ]),
  },
  lineChart: {
    name: "折れ線グラフ", group: "数字", use: "増え方・減り方の流れを見せる",
    build: content("折れ線グラフ", (a) => [
      { id: newId(), t: "chart", kind: "line", ...a, fs: 22, c: "accent", unit: "%", rows: [{ l: "4月", v: 20 }, { l: "5月", v: 35 }, { l: "6月", v: 41 }, { l: "7月", v: 62 }] },
    ]),
  },
  ring: {
    name: "割合の輪", group: "数字", use: "全体のうちのどれくらいかを 1 つ見せる",
    build: content("割合で見る", (a, th) => {
      const d = Math.min(a.h, 400);
      return [
        { id: newId(), t: "ring", p: 72, x: a.x + 20, y: a.y + (a.h - d) / 2, w: d, h: d, fs: 72, c: "accent" },
        text("**72%** の人が「続けたい」と答えました。\n理由や背景をここに書きます。", { x: a.x + d + 80, y: a.y, w: a.w - d - 80, h: a.h }, { fs: size(th) + 2, va: "middle" }),
      ];
    }),
  },
  table: {
    name: "表", group: "数字", use: "項目ごとに、細かく比べる",
    build: content("表", (a, th) => [
      { id: newId(), t: "table", ...a, h: Math.min(a.h, 340), fs: Math.min(size(th), 22), c: "ink", rows: [["項目", "A 案", "B 案"], ["費用", "小さい", "大きい"], ["期間", "1 か月", "3 か月"], ["向いている場面", "まず試す", "全社で使う"]] },
    ]),
  },
  blank: {
    name: "見出しだけ", group: "はじめ・区切り", use: "見出しだけを置いて、あとは自由に組む",
    build: content("見出し", () => []),
  },
} as const satisfies Record<string, Layout>;

export type LayoutKey = keyof typeof LAYOUTS;
export const LAYOUT_KEYS = Object.keys(LAYOUTS) as LayoutKey[];

export function buildSlide(key: LayoutKey, theme: Theme): SlideDoc {
  const { build, timed }: Layout = LAYOUTS[key];
  const doc: SlideDoc = { id: newId("s"), notes: "", ...build(theme) };
  return timed ? doc : autoAnimate(doc);
}

/**
 * 型を替えたとき、見出しと一言を新しい型の場所・大きさに合わせる。
 * 自分で動かした部品（役割のないもの）はそのまま残し、色は名前で持っているので自然に替わる。
 */
export function refit(doc: SlideDoc, theme: Theme): SlideDoc {
  const master = theme.masters[doc.master];
  return {
    ...doc,
    els: doc.els.map((e) => {
      if (e.t !== "text" || !e.role) return e;
      const slot = e.role === "title" ? master.title : master.body;
      return { ...e, ...pick(slot), ...fromSlot(slot) };
    }),
  };
}
