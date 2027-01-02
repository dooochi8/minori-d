import { arrowClip, isBigFigure } from "./metrics";
import type { El } from "./schema";

/**
 * 動きの一覧と CSS。
 * 種類と呼び名は「DDAL の仕様」の 28 種類にそろえ、CSS はこのアプリ用に書いた。
 * スクリプトは使わない（iframe は sandbox で止めてある）。部品ごとに --d（待ち時間）と --t（長さ）を渡す。
 * 位置と回転は外側の .el、動きは内側の .m が持つので、傾けた部品にも同じ動きを付けられる。
 */
export type MotionGroup = "basic" | "text" | "data" | "entrance" | "emphasis" | "scene";
type Motion = {
  name: string;
  group: MotionGroup;
  hint: string;
  /** 付けたときの長さ（秒）。書かないときは 0.7 秒 */
  length?: number;
  /** 現れたあとに繰り返す、1 回の長さ（秒） */
  loop?: number;
};
export const LOOPS = 3;
/** ケンバーンズは、長さの指定にかかわらず、この秒数で寄る */
const KEN = 6;

export const MOTIONS = {
  fade: { name: "フェードイン", group: "basic", hint: "その場で現れる" },
  up: { name: "フェードアップ", group: "basic", hint: "少し下から上がる" },
  left: { name: "スライドイン（左）", group: "basic", hint: "左から滑り込む" },
  zoom: { name: "スケールイン", group: "basic", hint: "少し小さい所から大きくなる" },
  wipe: { name: "ワイプ", group: "basic", hint: "左から右へ見えてくる" },
  rise: { name: "マスクリビール", group: "basic", hint: "下から上へ見えてくる" },
  type: { name: "タイプライター", group: "text", hint: "1 文字ずつ打つように出る" },
  chars: { name: "テキストスタッガー", group: "text", hint: "1 文字ずつ上がってくる", length: 0.8 },
  mark: { name: "マーカー", group: "text", hint: "大事な所に線を引く", length: 0.8 },
  count: { name: "カウントアップ", group: "data", hint: "0 から数字が増える", length: 1.4 },
  slot: { name: "数字のスロット", group: "data", hint: "数字が回って止まる", length: 1.6 },
  draw: { name: "ラインドロー", group: "data", hint: "輪・グラフ・アイコンを描く", length: 1.4 },
  down: { name: "フェードダウン", group: "entrance", hint: "少し上から下りる" },
  right: { name: "スライドイン（右）", group: "entrance", hint: "右から滑り込む" },
  pop: { name: "ポップイン", group: "entrance", hint: "少し行き過ぎて戻る" },
  bounce: { name: "バウンスイン", group: "entrance", hint: "弾んで止まる", length: 1 },
  blur: { name: "ブラーイン", group: "entrance", hint: "ピントが合う" },
  flip: { name: "フリップイン", group: "entrance", hint: "板が起き上がる" },
  rotate: { name: "ローテートイン", group: "entrance", hint: "少し回りながら現れる" },
  float: { name: "フローティング", group: "emphasis", hint: "ゆっくり浮き沈みする", loop: 2.6 },
  pulse: { name: "パルス", group: "emphasis", hint: "鼓動のように動く", loop: 1.6 },
  swing: { name: "スイング", group: "emphasis", hint: "左右に小さく揺れる", loop: 2.2 },
  shake: { name: "シェイク", group: "emphasis", hint: "小刻みに震える", loop: 2.2 },
  ken: { name: "ケンバーンズ", group: "emphasis", hint: "写真にゆっくり寄る" },
  spot: { name: "スポットライト", group: "scene", hint: "順番の間だけ明るくする", length: 2 },
  hold: { name: "出て消える", group: "scene", hint: "決めた時間だけ見せる", length: 2 },
  move: { name: "カーソル移動", group: "scene", hint: "離れた所から動いてくる", length: 1.2 },
  ripple: { name: "クリックの波紋", group: "scene", hint: "輪が広がって消える", length: 0.8 },
} as const satisfies Record<string, Motion>;

export type MotionKey = keyof typeof MOTIONS;
export const MOTION_KEYS = Object.keys(MOTIONS) as [MotionKey, ...MotionKey[]];
export const MOTION_GROUPS: Record<MotionGroup, string> = {
  basic: "基本",
  text: "文字",
  data: "数字と図",
  entrance: "目立つ登場",
  emphasis: "強調",
  scene: "場面",
};
export const MOTION_GROUP_KEYS = Object.keys(MOTION_GROUPS) as MotionGroup[];

/** その部品に付けたときの長さ（秒） */
export function defaultLength(kind: MotionKey, el: { t: string; s?: string }): number {
  if (kind === "type" && el.s) return Math.min(Math.max(el.s.length * 0.06, 0.5), 6);
  return (MOTIONS[kind] as Motion).length ?? 0.7;
}

/** スライドを開いてから、動きが全部終わるまでの秒数 */
export function motionEnd(an: { k: MotionKey; d: number; t: number }): number {
  if (an.k === "ken") return an.d + Math.max(an.t, KEN);
  // 棒グラフの最後の棒は、長さの指定より 1 割ほど遅れて伸びきる
  if (an.k === "draw") return an.d + an.t * 1.1;
  return an.d + an.t + ((MOTIONS[an.k] as Motion).loop ?? 0) * LOOPS;
}

export const playingTime = (els: { an?: { k: MotionKey; d: number; t: number } }[]): number =>
  Math.max(0, ...els.map((e) => (e.an ? motionEnd(e.an) : 0)));

/** その部品に付けて意味がある動きか */
export function motionFits(kind: MotionKey, el: { t: string; s?: string }): boolean {
  const hasText = (el.t === "text" || el.t === "shape") && !!el.s?.trim();
  switch (kind) {
    case "type":
    case "chars":
    case "mark":
      return hasText;
    case "count":
    case "slot":
      return (hasText && /\d/.test(el.s ?? "")) || (kind === "count" && el.t === "ring");
    case "draw":
      return el.t === "ring" || el.t === "chart" || el.t === "icon";
    case "ken":
      return el.t === "image";
    default:
      return true;
  }
}

type SuitKey = El["t"] | "title" | "figure" | "arrow" | "cursor";
const SUITED: Record<SuitKey, MotionKey[]> = {
  title: ["rise", "chars", "blur", "fade"],
  text: ["up", "mark", "type", "fade"],
  figure: ["count", "slot", "pop", "up"],
  shape: ["up", "pop", "left", "zoom"],
  arrow: ["wipe", "left", "up"],
  image: ["zoom", "ken", "wipe", "blur"],
  icon: ["draw", "pop", "float", "up"],
  cursor: ["move", "fade"],
  table: ["wipe", "up", "fade"],
  ring: ["draw", "count", "pop"],
  chart: ["draw", "wipe", "up"],
};

function suitKey(el: El): SuitKey {
  if (el.role === "title") return "title";
  if ((el.t === "text" || el.t === "shape") && isBigFigure(el)) return "figure";
  if (el.t === "shape" && el.shape === "arrow") return "arrow";
  if (el.t === "icon" && el.n === "cursor") return "cursor";
  return el.t;
}

export function suitedMotions(els: El[]): MotionKey[] {
  const own = els.flatMap((el) => SUITED[suitKey(el)].filter((k) => motionFits(k, el)));
  return [...new Set<MotionKey>(els.length > 1 ? [...own, "spot"] : own)];
}

const enter = (name: string, from: string) => `@keyframes m-${name}{from{${from}}}`;

export const MOTION_CSS = `
${enter("fade", "opacity:0")}
${enter("up", "opacity:0;transform:translateY(24px)")}
${enter("down", "opacity:0;transform:translateY(-24px)")}
${enter("left", "opacity:0;transform:translateX(-60px)")}
${enter("right", "opacity:0;transform:translateX(60px)")}
${enter("zoom", "opacity:0;transform:scale(.85)")}
${enter("blur", "opacity:0;filter:blur(16px)")}
${enter("flip", "opacity:0;transform:perspective(900px) rotateX(-75deg)")}
${enter("rotate", "opacity:0;transform:rotate(-14deg) scale(.9)")}
${enter("move", "transform:translate(var(--fx,-200px),var(--fy,160px))")}
@keyframes m-pop{0%{opacity:0;transform:scale(.5)}65%{opacity:1;transform:scale(1.1)}}
@keyframes m-bounce{0%{opacity:0;transform:translateY(64px)}50%{opacity:1;transform:translateY(-16px)}72%{transform:translateY(8px)}88%{transform:translateY(-3px)}}
@keyframes m-wipe{from{clip-path:inset(-40px 100% -40px -40px)}to{clip-path:inset(-40px)}}
@keyframes m-rise{from{clip-path:inset(100% -40px -40px -40px)}to{clip-path:inset(-40px)}}
@keyframes m-wipe-arrow{from{clip-path:${arrowClip({ right: "0%" })}}}
@keyframes m-rise-arrow{from{clip-path:${arrowClip({ top: "100%", tip: "100%" })}}}
@keyframes m-hold{0%,100%{opacity:0}12%,88%{opacity:1}}
@keyframes m-ripple{0%{opacity:0;transform:scale(.2)}10%{opacity:.8}100%{opacity:0;transform:scale(1)}}
@keyframes m-dim{from{opacity:1}to{opacity:.22}}
@keyframes m-lit{from{opacity:.22}to{opacity:1}}
@keyframes m-float{50%{transform:translateY(-14px)}}
@keyframes m-pulse{50%{transform:scale(1.06)}}
@keyframes m-swing{25%{transform:rotate(4deg)}75%{transform:rotate(-4deg)}}
@keyframes m-shake{0%,60%,100%{transform:none}66%,78%,90%{transform:translateX(-7px)}72%,84%,96%{transform:translateX(7px)}}
@keyframes m-ken{from{transform:scale(1)}to{transform:scale(1.1)}}
@keyframes m-char{from{opacity:0;top:.5em}}
@keyframes m-mark{from{background-size:0 100%}}
@keyframes m-reel{from{transform:none}}
@keyframes m-stroke{from{stroke-dashoffset:var(--len,100)}}
@keyframes m-growy{from{transform:scaleY(0)}}
@keyframes m-growx{from{transform:scaleX(0)}}

.m-ripple{opacity:0}
.cv-edit .m-hold,.cv-edit .m-ripple{opacity:.55}
.dd-animate .m{animation:m-fade var(--t) cubic-bezier(.22,.8,.24,1) var(--d) both}
${["up", "down", "left", "right", "zoom", "blur", "flip", "rotate", "pop", "wipe", "rise"]
  .map((k) => `.dd-animate .m-${k}{animation-name:m-${k}}`)
  .join("\n")}
.dd-animate .arrow.m-wipe{animation-name:m-wipe-arrow}
.dd-animate .arrow.m-rise{animation-name:m-rise-arrow}
.dd-animate .m-bounce{animation-name:m-bounce;animation-timing-function:ease-out}
.dd-animate .m-move{animation-name:m-move;animation-timing-function:ease-in-out}
.dd-animate .m-hold{animation-name:m-hold;animation-timing-function:linear}
.dd-animate .m-ripple{animation-name:m-ripple;animation-timing-function:ease-out}
.dd-animate .m-float,.dd-animate .m-pulse,.dd-animate .m-swing,.dd-animate .m-shake{
  animation:m-fade var(--t) ease var(--d) both,var(--loop) ease-in-out calc(var(--d) + var(--t)) ${LOOPS}}
${(["float", "pulse", "swing", "shake"] as const).map((k) => `.m-${k}{--loop:m-${k} ${MOTIONS[k].loop}s}`).join("")}
.dd-animate .m-ken img{animation:m-ken ${KEN}s ease-out var(--d) both}
.dd-animate .m-spot{
  animation-name:var(--k1,m-dim),var(--k1,m-lit),var(--k2,m-dim),var(--k2,m-lit);
  animation-duration:.4s;animation-timing-function:ease;animation-fill-mode:forwards;
  animation-delay:var(--ss),var(--d),calc(var(--d) + var(--t)),var(--se)}
.dd-animate .m-type,.dd-animate .m-chars{animation:none}
.dd-animate .m-type .ch{animation:m-fade .01s linear calc(var(--d) + var(--i) * var(--step)) both}
.dd-animate .m-chars .ch{animation:m-char .45s cubic-bezier(.22,.8,.24,1) calc(var(--d) + var(--i) * var(--step)) both}
.dd-animate .m-mark,.dd-animate .m-count,.dd-animate .m-slot{animation-duration:.4s}
.dd-animate .m-mark .hl{animation:m-mark var(--t) cubic-bezier(.4,.1,.3,1) calc(var(--d) + .25s) both}
.dd-animate .m-count .strip{animation:m-reel var(--t) steps(var(--n)) var(--d) both}
.dd-animate .m-slot .strip{animation:m-reel calc(var(--t) * var(--w)) cubic-bezier(.15,.6,.2,1) var(--d) both}
.dd-animate .m-draw{animation-duration:.3s}
.dd-animate .m-draw .stroke{animation:m-stroke var(--t) ease-in-out var(--d) both}
.dd-animate .m-draw .bar{animation:m-growy calc(var(--t) * .6) cubic-bezier(.22,.8,.24,1) calc(var(--d) + var(--t) * .5 * var(--p)) both}
.dd-animate .m-draw .bar.across{animation-name:m-growx}
.dd-animate .m-draw .dot{animation:m-fade .3s ease calc(var(--d) + var(--t) * var(--p)) both}
@media (prefers-reduced-motion:reduce){.dd-animate .m,.dd-animate .m *{animation:none!important}}
@media print{.dd-animate .m,.dd-animate .m *{animation:none!important}}
`;
