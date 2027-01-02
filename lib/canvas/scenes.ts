import type { Layout } from "./layouts";
import { defaultLength, type MotionKey } from "./motion";
import { columns, heading, icon, pick, shape, text, type Box } from "./parts";
import { FONT, newId, type Anim, type El, type Theme } from "./schema";

const BOARD = { w: 1088, h: 480 };
const MAX_SCALE = 1.15;
const MIN_FONT = 14;

const on = <T extends El>(el: T, k: MotionKey, d: number, an: Partial<Anim> = {}): T => ({ ...el, an: { k, d, t: defaultLength(k, el), ...an } });
const at = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const together = (els: El[], k: MotionKey, d: number, an: Partial<Anim> = {}): El[] => {
  const g = newId("g");
  return els.map((el) => ({ ...on(el, k, d, an), g }));
};

function fitBoard(els: El[], area: Box): El[] {
  const k = Math.min(area.w / BOARD.w, area.h / BOARD.h, MAX_SCALE);
  const left = area.x + (area.w - BOARD.w * k) / 2;
  const top = area.y + (area.h - BOARD.h * k) / 2;
  return els.map((el) => {
    const next = { ...el, x: left + el.x * k, y: top + el.y * k, w: el.w * k, h: el.h * k };
    if ("fs" in next) next.fs = Math.min(Math.max(Math.round(next.fs * k), MIN_FONT), FONT.data);
    if ("r" in next && next.r) next.r *= k;
    if (next.an?.fx !== undefined) next.an = { ...next.an, fx: next.an.fx * k, fy: (next.an.fy ?? 0) * k };
    return next;
  });
}

const scene = (name: string, use: string, title: string, build: () => El[]) => ({
  name,
  group: "動きのある場面",
  use,
  timed: true,
  build: (theme: Theme) => ({
    master: "content",
    els: [on(heading(theme, "content", title), "rise", 0.2), ...fitBoard(build(), pick(theme.masters.content.body))],
  }),
} as const satisfies Layout);

function chat(): El[] {
  const answers = ["日程は **金曜まで** に決める", "会場は 2 つにしぼった", "次は見積もりを取る"];
  return [
    on(shape("", at(0, 0, 1088, 480), { r: 32, sh: true }), "fade", 0.5),
    on(shape("", at(500, 32, 556, 76), { fill: "accent", r: 38 }), "up", 1),
    on(text("会議のメモを 3 つにまとめて", at(532, 32, 492, 76), { c: "onAccent", b: true, fs: 26, va: "middle" }), "type", 1.4, { t: 1.2 }),
    on(shape("", at(32, 140, 64, 64), { shape: "ellipse", fill: "soft" }), "pop", 2.8),
    on(icon("spark", at(46, 154, 36, 36)), "pop", 2.8),
    on(shape("考え中…", at(116, 140, 200, 64), { fill: "soft", r: 32, fs: 24 }), "hold", 3, { t: 1.6 }),
    on(shape("", at(116, 140, 720, 308), { fill: "soft", r: 32 }), "fade", 4.6, { t: 0.4 }),
    ...answers.flatMap((s, i) => [
      on(icon("check", at(152, 172 + i * 86, 44, 44)), "draw", 5 + i * 0.6, { t: 0.5 }),
      on(text(s, at(216, 166 + i * 86, 584, 56), { fs: 28, va: "middle" }), i ? "up" : "mark", 5 + i * 0.6),
    ]),
  ];
}

function operation(): El[] {
  return [
    ...together(
      [
        shape("", at(0, 0, 1088, 480), { r: 28, sh: true }),
        shape("", at(12, 12, 1064, 44), { fill: "soft", r: 20 }),
        ...[0, 1, 2].map((i) => shape("", at(32 + i * 26, 27, 14, 14), { shape: "ellipse", fill: "accent2" })),
      ],
      "up",
      0.5,
    ),
    ...[["お名前", "山田 花子", 1.4], ["内容", "資料を 3 部ください", 2.3]].flatMap(([label, value, d], i) => [
      on(text(String(label), at(48, 88 + i * 132, 440, 34), { fs: 20, c: "muted", b: true }), "fade", 0.9),
      on(shape("", at(48, 126 + i * 132, 440, 64), { fill: "bg", stroke: "line", r: 16 }), "fade", 0.9),
      on(text(String(value), at(68, 126 + i * 132, 400, 64), { fs: 26, va: "middle" }), "type", Number(d)),
    ]),
    on(shape("送る", at(48, 372, 200, 68), { fill: "accent", c: "onAccent", b: true, fs: 26, r: 34 }), "fade", 0.9),
    on(shape("", at(540, 92, 500, 348), { fill: "soft", r: 28 }), "fade", 5.2),
    on(icon("check", at(734, 130, 112, 112)), "draw", 5.5, { t: 0.8 }),
    on(text("受け付けました", at(560, 266, 460, 60), { fs: 38, b: true, al: "center", va: "middle", font: "heading" }), "up", 5.9),
    on(text("担当から、1 日以内にご連絡します。", at(560, 336, 460, 60), { fs: 22, al: "center" }), "up", 6.2),
    on(shape("", at(150, 374, 100, 100), { shape: "ellipse", fill: null, stroke: "accent" }), "ripple", 4.6),
    on(icon("cursor", at(190, 418, 48, 48), "ink"), "move", 3.4, { fx: 520, fy: -220 }),
  ];
}

function spotlight(): El[] {
  const points = [["search", "調べる", "困っていることを、\n3 人に聞く"], ["pen", "作る", "小さく作って、\n自分で使ってみる"], ["users", "広げる", "うまくいった型を、\nチームに渡す"]] as const;
  return columns(at(0, 30, 1088, 400), 3, 32).flatMap((b, i) =>
    together(
      [
        shape("", b, { r: 32, sh: true }),
        shape("", at(b.x + 36, b.y + 36, 96, 96), { shape: "ellipse", fill: "soft" }),
        icon(points[i][0], at(b.x + 58, b.y + 58, 52, 52)),
        text(points[i][1], at(b.x + 36, b.y + 160, b.w - 72, 56), { fs: 36, b: true, font: "heading" }),
        text(points[i][2], at(b.x + 36, b.y + 232, b.w - 72, 120), { fs: 24, c: "muted" }),
      ],
      "spot",
      1.2 + i * 2.2,
      { t: 2.2 },
    ),
  );
}

function checklist(): El[] {
  const tasks = ["目的を 1 行で書いた", "読む人を決めた", "数字の出どころを確かめた", "最後に声に出して読んだ"];
  return [
    ...tasks.flatMap((s, i) => {
      const y = i * 122;
      const d = 1.2 + i * 0.8;
      return [
        on(shape("", at(0, y, 700, 102), { r: 26, sh: true }), "fade", 0.6),
        on(shape("", at(24, y + 21, 60, 60), { shape: "ellipse", fill: "soft" }), "fade", 0.6),
        on(text(s, at(112, y, 564, 102), { fs: 28, b: true, va: "middle" }), "fade", 0.6),
        on(icon("check", at(35, y + 32, 38, 38)), "draw", d, { t: 0.5 }),
      ];
    }),
    on({ id: newId(), t: "ring", p: 100, x: 776, y: 50, w: 290, h: 290, fs: 58, c: "accent" }, "draw", 1.2, { t: 2.9 }),
    on(text("準備ができました", at(736, 372, 352, 60), { fs: 30, b: true, al: "center", va: "middle", font: "heading" }), "pop", 4.3),
  ];
}

function swap(): El[] {
  const steps = (names: string[], fill: "soft" | "accent", y: number) =>
    columns(at(48, y, 992, 120), names.length, 24).map((b, i) =>
      shape(names[i], b, { shape: "arrow", fill, c: fill === "soft" ? "ink" : "onAccent", b: true, fs: 28, r: 0 }),
    );
  const board = (label: string, names: string[], fill: "soft" | "accent") => [
    shape("", at(0, 0, 1088, 330), { r: 32, sh: true }),
    text(label, at(48, 36, 600, 60), { fs: 34, b: true, c: fill === "soft" ? "muted" : "accent", font: "heading" }),
    ...steps(names, fill, 140),
  ];
  return [
    ...together(board("いままで", ["集める", "写す", "直す", "送る"], "soft"), "hold", 0.7, { t: 3 }),
    ...together(board("これから", ["選ぶ", "送る"], "accent"), "right", 3.7),
    on(text("3 時間", at(140, 370, 300, 100), { fs: 52, b: true, c: "muted", al: "right", va: "middle", font: "heading" }), "up", 1.2),
    on(icon("arrow", at(508, 384, 72, 72)), "wipe", 4.2),
    on(text("20 分", at(648, 360, 360, 120), { fs: 80, b: true, c: "accent", va: "middle", font: "heading" }), "count", 4.5),
  ];
}

function flow(): El[] {
  const stops = [["mail", "届く", "申し込みが入る"], ["doc", "まとめる", "内容を表に移す"], ["users", "確かめる", "担当が目を通す"], ["check", "返す", "その日のうちに"]] as const;
  const cols = columns(at(0, 60, 1088, 360), stops.length, 0);
  return [
    ...cols.slice(1).map((b, i) => on(shape("", at(b.x - b.w / 2 + 70, 142, b.w - 140, 8), { fill: "accent2", r: 4 }), "wipe", 1.2 + i * 0.9, { t: 0.5 })),
    ...cols.flatMap((b, i) => {
      const x = b.x + b.w / 2;
      const d = 0.7 + i * 0.9;
      const last = i === stops.length - 1;
      return [
        on(shape("", at(x - 64, 82, 128, 128), { shape: "ellipse", fill: last ? "accent" : "surface", sh: true }), "pop", d),
        on(icon(stops[i][0], at(x - 30, 116, 60, 60), last ? "onAccent" : "accent"), "draw", d + 0.2, { t: 0.7 }),
        on(text(stops[i][1], at(b.x, 244, b.w, 54), { fs: 32, b: true, al: "center", font: "heading" }), "up", d + 0.2),
        on(text(stops[i][2], at(b.x, 306, b.w, 44), { fs: 22, c: "muted", al: "center" }), "up", d + 0.3),
      ];
    }),
  ];
}

function stairs(): El[] {
  const levels = [["1 か月目", "まず 1 人で"], ["3 か月目", "チームで"], ["半年", "部署で"], ["1 年", "全社で"]];
  return columns(at(0, 0, 1088, BOARD.h), levels.length, 20).flatMap((b, i) => {
    const h = 130 + i * 90;
    const y = BOARD.h - h;
    const last = i === levels.length - 1;
    const c = last ? "onAccent" : "ink";
    return together(
      [
        shape("", at(b.x, y, b.w, h), { fill: last ? "accent" : "soft", r: 24 }),
        text(levels[i][0], at(b.x + 24, y + 22, b.w - 48, 36), { fs: 22, c, va: "middle" }),
        text(levels[i][1], at(b.x + 24, y + 60, b.w - 48, 48), { fs: 30, b: true, c, font: "heading", va: "middle" }),
      ],
      "up",
      0.7 + i * 0.6,
    );
  });
}

function growth(): El[] {
  return [
    ...together([shape("", at(0, 0, 400, 360), { r: 32, sh: true }), text("使った人", at(40, 40, 320, 44), { fs: 26, c: "muted", b: true })], "up", 0.6),
    on(text("3.5倍", at(40, 110, 340, 130), { fs: 92, b: true, c: "accent", va: "middle", font: "heading" }), "count", 1),
    on(text("4 月から 7 月まで", at(40, 264, 320, 44), { fs: 22, c: "muted" }), "fade", 1.2),
    on(
      { id: newId(), t: "chart", kind: "line", ...at(440, 0, 648, 360), fs: 22, c: "accent", unit: "人", rows: [{ l: "4月", v: 20 }, { l: "5月", v: 28 }, { l: "6月", v: 45 }, { l: "7月", v: 70 }] },
      "draw",
      1.4,
      { t: 1.8 },
    ),
    on(shape("", at(0, 392, 1088, 88), { fill: "soft", r: 26 }), "fade", 3.2),
    on(text("増えたきっかけは、**使い方の会** を開いたこと", at(36, 392, 1016, 88), { fs: 30, b: true, va: "middle" }), "mark", 3.5),
  ];
}

function network(): El[] {
  const cx = BOARD.w / 2;
  const cy = BOARD.h / 2;
  const around = ["営業", "経理", "人事", "開発", "広報", "窓口"];
  const places = around.map((name, i) => {
    const turn = -Math.PI / 2 + Math.PI / 6 + (i * Math.PI) / 3;
    return { name, x: Math.cos(turn) * 400, y: Math.sin(turn) * 200, d: 1.1 + i * 0.35 };
  });
  return [
    ...places.map(({ x, y, d }) => {
      const length = Math.hypot(x, y);
      return on(shape("", at(cx + x / 2 - length / 2, cy + y / 2 - 3, length, 6), { fill: "accent2", r: 3, rot: (Math.atan2(y, x) * 180) / Math.PI }), "wipe", d, { t: 0.5 });
    }),
    on(shape("共通の\n置き場", at(cx - 100, cy - 100, 200, 200), { shape: "ellipse", fill: "accent", c: "onAccent", b: true, fs: 32, sh: true }), "pop", 0.6),
    ...places.map(({ name, x, y, d }) =>
      on(shape(name, at(cx + x - 88, cy + y - 38, 176, 76), { r: 38, b: true, fs: 28, sh: true }), "pop", d + 0.3),
    ),
  ];
}

function words(): El[] {
  return [
    on(text("大事なのは、", at(0, 70, 1088, 90), { fs: 52, b: true, al: "center", va: "middle", c: "muted", font: "heading" }), "chars", 0.6),
    on(text("**つづけられる** こと。", at(0, 170, 1088, 130), { fs: 84, b: true, al: "center", va: "middle", font: "heading" }), "blur", 1.7, { t: 0.9 }),
    on(shape("", at(394, 320, 300, 10), { fill: "accent", r: 5 }), "wipe", 2.5),
    on(text("毎日 10 分からで、十分です。", at(0, 360, 1088, 60), { fs: 28, al: "center", va: "middle", c: "muted" }), "up", 2.9),
  ];
}

export const SCENES = {
  sceneChat: scene("AI とのやり取り", "質問を打つと、考えてから答えが出る流れを見せる", "AI に聞いてみる", chat),
  sceneOperation: scene("画面の操作", "入力して、ボタンを押して、結果が出るまでを見せる", "3 分でできる申し込み", operation),
  sceneSpotlight: scene("順番に注目", "話している所だけを明るくして、順に説明する", "進める 3 つの段階", spotlight),
  sceneChecklist: scene("できたことの確認", "チェックが 1 つずつ付いて、全部そろう", "出す前に確かめること", checklist),
  sceneSwap: scene("前と後の入れ替わり", "同じ場所で、いままでがこれからに替わる", "手間が、ここまで減る", swap),
  sceneFlow: scene("つながる流れ", "左から右へ、段階が順につながっていく", "申し込みから返事まで", flow),
  sceneStairs: scene("階段", "右へ行くほど高くなり、広がり方を見せる", "小さく始めて、広げる", stairs),
  sceneGrowth: scene("数字の伸び", "数字が増え、線が伸び、最後に理由へ線を引く", "3 か月でこう変わった", growth),
  sceneNetwork: scene("真ん中から広がる", "中心から線が伸びて、まわりとつながる", "1 か所に集めて、みんなで使う", network),
  sceneWords: scene("ことばの演出", "ひとことを、間をとって大きく見せる", "おぼえてほしいこと", words),
} as const satisfies Record<string, Layout>;

export const SCENE_KEYS = Object.keys(SCENES) as (keyof typeof SCENES)[];
