import { ICON_NAMES } from "@/lib/canvas/icons";
import { LAYOUTS } from "@/lib/canvas/layouts";
import { MOTION_GROUPS, MOTIONS } from "@/lib/canvas/motion";
import { COLOR_TOKENS, MAX_CANVAS_SLIDES, MAX_ELEMENTS } from "@/lib/canvas/schema";
import { BUILTIN_THEMES } from "@/lib/canvas/themes";

const PARTS = {
  共通: "id・t（種類）・x・y・w・h（左上が 0,0 の 1280×720）・rot（傾き）・op（濃さ 0〜1）・an（動き）・g（同じ値の部品は 1 つのまとまり）・role（title＝見出し、subtitle＝一言）",
  text: "文字。s＝文章（**大事な所** で色が付く、改行は \\n）、fs＝文字の大きさ、c＝色、b＝太字、al＝横の寄せ、va＝縦の寄せ、list＝箇条書き",
  shape: "図形。shape＝rect・ellipse・arrow、fill＝塗り、stroke＝線、r＝角の丸み、sh＝影。文字も入れられる",
  image: "画像。中身は「[画像]」とだけ返す。alt＝説明",
  icon: "アイコン。n＝名前",
  table: "表。rows＝行ごとの文字",
  ring: "割合の輪。p＝0〜100",
  chart: "グラフ。kind＝bar・hbar・line、rows＝{l: 名前, v: 数}、unit＝単位",
};

const TIPS = [
  "1 枚で伝えることは 1 つにする。見出しは結論を短く書く。",
  "色は名前（accent など）で指定すると、型を替えても合う。",
  "動きは読む順に付ける。1 枚に使う種類は 2〜3 までにする。",
  "強調の動き（浮き沈み・揺れ）は、1 枚に 1 か所までにする。",
  "話す内容は、スライドに詰め込まずに台本（notes）へ書く。",
];

export function buildGuide(ownTemplates: { id: string; name: string }[]) {
  return {
    templates: [
      ...ownTemplates.map(({ id, name }) => ({ id, name, kind: "自分で作った会社の型" })),
      ...BUILTIN_THEMES.map(({ id, theme }) => ({ id, name: theme.name, kind: "はじめから入っている型" })),
    ],
    layouts: Object.entries(LAYOUTS).map(([key, { name, group }]) => ({ key, name, group })),
    parts: PARTS,
    colors: COLOR_TOKENS,
    icons: ICON_NAMES,
    motion: {
      an: "k＝動きの種類、d＝開いてから動き出すまでの秒数、t＝長さの秒数。move だけは fx・fy＝出発点のずれ",
      kinds: Object.entries(MOTIONS).map(([k, { name, group, hint }]) => ({ k, name, group: MOTION_GROUPS[group], hint })),
    },
    limits: { slides: MAX_CANVAS_SLIDES, partsPerSlide: MAX_ELEMENTS },
    tips: TIPS,
  };
}
