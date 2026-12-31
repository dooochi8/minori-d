import { mix } from "@/lib/brand/color";
import { textLayout } from "@/lib/canvas/frame";
import { isLightFill, LINE_HEIGHT, LIST, MARK_STRENGTH, rollingNumber, SAID } from "@/lib/canvas/metrics";
import { segments } from "@/lib/canvas/render";
import type { Color, ElOf, Slot, Theme } from "@/lib/canvas/schema";
import { hexOf, paint, solid } from "./paint";
import { emu, fontSize, tag, xmlText } from "./xml";

const ANCHOR = { top: "t", middle: "ctr", bottom: "b" } as const;
const ALIGN = { left: "l", center: "ctr", right: "r" } as const;

export type RunStyle = {
  fs: number;
  c: Color;
  b?: boolean;
  i?: boolean;
  underline?: boolean;
  font?: "heading" | "body";
  alpha?: number;
  highlight?: string;
};

export function runProps(name: "a:rPr" | "a:endParaRPr" | "a:defRPr", s: RunStyle, theme: Theme): string {
  const face = s.font === "heading" ? "mj" : "mn";
  return tag(
    name,
    { ...(name === "a:defRPr" ? {} : { lang: "ja-JP", altLang: "en-US" }), sz: fontSize(s.fs), b: s.b ?? false, i: s.i || undefined, u: s.underline ? "sng" : undefined },
    solid(s.c, theme, s.alpha),
    s.highlight ? tag("a:highlight", {}, tag("a:srgbClr", { val: s.highlight.slice(1) })) : "",
    tag("a:latin", { typeface: `+${face}-lt` }),
    tag("a:ea", { typeface: `+${face}-ea` }),
  );
}

export const run = (s: string, style: RunStyle, theme: Theme) => tag("a:r", {}, runProps("a:rPr", style, theme), tag("a:t", {}, xmlText(s) || " "));

type ParagraphStyle = { al: keyof typeof ALIGN; line: number; bullet?: { fs: number; first: boolean; alpha?: number } };

function paragraphProps(p: ParagraphStyle, theme: Theme): string {
  const indent = p.bullet ? emu(p.bullet.fs * LIST.indent) : 0;
  return tag(
    "a:pPr",
    { marL: indent, indent: -indent, algn: ALIGN[p.al] },
    tag("a:lnSpc", {}, tag("a:spcPts", { val: fontSize(p.line) })),
    tag("a:spcBef", {}, tag("a:spcPts", { val: p.bullet && !p.bullet.first ? fontSize(p.bullet.fs * LIST.gap) : 0 })),
    ...(p.bullet
      ? [tag("a:buClr", {}, paint("accent", theme, p.bullet.alpha)), tag("a:buFont", { typeface: "Arial" }), tag("a:buChar", { char: "•" })]
      : [tag("a:buNone")]),
  );
}

export const paragraph = (runs: string[], p: ParagraphStyle, end: RunStyle, theme: Theme) =>
  tag("a:p", {}, paragraphProps(p, theme), ...runs, runs.length ? "" : runProps("a:endParaRPr", end, theme));

type TextEl = ElOf<"text"> | ElOf<"shape">;
type Piece = { text: string; strong: boolean };

const plain = (s: string): Piece[] => [{ text: s.replace(/\*\*/g, ""), strong: false }];

function piecesOf(el: TextEl, s: string): Piece[] {
  if (rollingNumber(el, s)) return plain(s);
  const found = segments(s);
  return el.an?.k === "mark" && !found.some((p) => p.strong) ? found.map((p) => ({ ...p, strong: true })) : found;
}

function linesOf(el: TextEl): Piece[][] {
  if (el.t === "text" && el.list) return el.s.split("\n").map((line) => piecesOf(el, line));
  const lines: Piece[][] = [[]];
  for (const { text, strong } of piecesOf(el, el.s)) {
    text.split("\n").forEach((line, i) => {
      if (i > 0) lines.push([]);
      if (line) lines.at(-1)?.push({ text: line, strong });
    });
  }
  return lines;
}

function strongStyle(el: TextEl, base: RunStyle, theme: Theme): RunStyle {
  if (el.an?.k === "mark") {
    const paper = el.t === "shape" && el.fill ? hexOf(el.fill, theme) : theme.colors.bg;
    return { ...base, b: true, highlight: mix(paper, theme.colors.accent2, (MARK_STRENGTH / 100) * (el.op ?? 1)) };
  }
  const onFill = el.t === "shape" && !isLightFill(el.fill);
  return onFill ? { ...base, b: true, underline: true } : { ...base, b: true, c: "accent" };
}

type Insets = { l: number; t: number; r: number; b: number };
const NO_INSETS: Insets = { l: 0, t: 0, r: 0, b: 0 };

const bodyProps = (va: keyof typeof ANCHOR, pad: Insets) =>
  tag(
    "a:bodyPr",
    { wrap: "square", lIns: emu(pad.l), tIns: emu(pad.t), rIns: emu(pad.r), bIns: emu(pad.b), rtlCol: false, anchor: ANCHOR[va] },
    tag("a:noAutofit"),
  );

export function textBody(el: TextEl, theme: Theme): string {
  const { va, al, big } = textLayout(el);
  const base: RunStyle = { fs: el.fs, c: el.c, b: el.b, font: el.font, alpha: el.op };
  const strong = strongStyle(el, base, theme);
  const pad = el.t === "shape" && el.s ? { l: SAID.x, t: SAID.y, r: el.shape === "arrow" ? SAID.beforeArrowHead : SAID.x, b: SAID.y } : NO_INSETS;
  const isList = el.t === "text" && !!el.list;
  return tag(
    "p:txBody",
    {},
    bodyProps(va, pad),
    tag("a:lstStyle"),
    ...linesOf(el).map((line, i) =>
      paragraph(
        line.map((piece) => run(piece.text, piece.strong ? strong : base, theme)),
        { al, line: el.fs * (big ? LINE_HEIGHT.big : LINE_HEIGHT.body), bullet: isList ? { fs: el.fs, first: i === 0, alpha: el.op } : undefined },
        base,
        theme,
      ),
    ),
  );
}

export const slotLevel = (slot: Slot, heading: boolean, theme: Theme) =>
  tag(
    "a:lvl1pPr",
    { marL: 0, indent: 0, algn: ALIGN[slot.al ?? "left"] },
    tag("a:buNone"),
    runProps("a:defRPr", { fs: slot.fs, c: slot.c, b: slot.b, font: heading ? "heading" : "body" }, theme),
  );

export const slotBody = (slot: Slot, prompt: string, heading: boolean, theme: Theme) =>
  tag(
    "p:txBody",
    {},
    bodyProps(slot.va ?? "top", NO_INSETS),
    tag("a:lstStyle", {}, slotLevel(slot, heading, theme)),
    tag("a:p", {}, tag("a:r", {}, tag("a:rPr", { lang: "ja-JP", altLang: "en-US" }), tag("a:t", {}, xmlText(prompt)))),
  );
