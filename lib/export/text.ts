import { mix } from "@/lib/brand/color";
import { textLayout } from "@/lib/canvas/frame";
import { segments } from "@/lib/canvas/render";
import type { Color, ElOf, Slot, Theme } from "@/lib/canvas/schema";
import { hexOf, paint, solid } from "./paint";
import { emu, fontSize, tag, xmlText } from "./xml";

const ANCHOR = { top: "t", middle: "ctr", bottom: "b" } as const;
const ALIGN = { left: "l", center: "ctr", right: "r" } as const;
const BULLET_INDENT = 1.15;
const BULLET_GAP = 0.45;
const MARK_STRENGTH = 0.42;
const HEADING_LINE = 90;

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

type ParagraphStyle = { al: keyof typeof ALIGN; big?: boolean; bullet?: { fs: number; first: boolean } };

function paragraphProps(p: ParagraphStyle, theme: Theme): string {
  const indent = p.bullet ? emu(p.bullet.fs * BULLET_INDENT) : 0;
  return tag(
    "a:pPr",
    { marL: indent, indent: -indent, algn: ALIGN[p.al] },
    p.big ? tag("a:lnSpc", {}, tag("a:spcPct", { val: HEADING_LINE * 1000 })) : "",
    tag("a:spcBef", {}, tag("a:spcPts", { val: p.bullet && !p.bullet.first ? fontSize(p.bullet.fs * BULLET_GAP) : 0 })),
    ...(p.bullet
      ? [tag("a:buClr", {}, paint("accent", theme)), tag("a:buFont", { typeface: "Arial" }), tag("a:buChar", { char: "•" })]
      : [tag("a:buNone")]),
  );
}

export const paragraph = (runs: string[], p: ParagraphStyle, end: RunStyle, theme: Theme) =>
  tag("a:p", {}, paragraphProps(p, theme), ...runs, runs.length ? "" : runProps("a:endParaRPr", end, theme));

type TextEl = ElOf<"text"> | ElOf<"shape">;
type Piece = { text: string; strong: boolean };

function linesOf(el: TextEl): Piece[][] {
  const marksAll = el.an?.k === "mark" && !segments(el.s).some((p) => p.strong);
  const pieces = (s: string): Piece[] => segments(s).map((p) => ({ ...p, strong: p.strong || marksAll }));
  if (el.t === "text" && el.list) return el.s.split("\n").map(pieces);
  const lines: Piece[][] = [[]];
  for (const { text, strong } of pieces(el.s)) {
    text.split("\n").forEach((line, i) => {
      if (i > 0) lines.push([]);
      if (line) lines.at(-1)?.push({ text: line, strong });
    });
  }
  return lines;
}

function strongStyle(el: TextEl, base: RunStyle, theme: Theme): RunStyle {
  const paper = el.t === "shape" && el.fill ? hexOf(el.fill, theme) : theme.colors.bg;
  if (el.an?.k === "mark") return { ...base, b: true, highlight: mix(paper, theme.colors.accent2, MARK_STRENGTH) };
  const onFill = el.t === "shape" && !!el.fill && !["surface", "soft", "bg"].includes(el.fill);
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
  const pad = el.t === "shape" && el.s ? { l: 20, t: 12, r: el.shape === "arrow" ? 36 : 20, b: 12 } : NO_INSETS;
  const isList = el.t === "text" && !!el.list;
  return tag(
    "p:txBody",
    {},
    bodyProps(va, pad),
    tag("a:lstStyle"),
    ...linesOf(el).map((line, i) =>
      paragraph(
        line.map((piece) => run(piece.text, piece.strong ? strong : base, theme)),
        { al, big, bullet: isList ? { fs: el.fs, first: i === 0 } : undefined },
        base,
        theme,
      ),
    ),
  );
}

export function slotBody(slot: Slot, prompt: string, heading: boolean, theme: Theme): string {
  const style: RunStyle = { fs: slot.fs, c: slot.c, b: slot.b, font: heading ? "heading" : "body" };
  const level = tag(
    "a:lvl1pPr",
    { marL: 0, indent: 0, algn: ALIGN[slot.al ?? "left"] },
    tag("a:buNone"),
    runProps("a:defRPr", style, theme),
  );
  return tag(
    "p:txBody",
    {},
    bodyProps(slot.va ?? "top", NO_INSETS),
    tag("a:lstStyle", {}, level),
    tag("a:p", {}, tag("a:r", {}, tag("a:rPr", { lang: "ja-JP", altLang: "en-US" }), tag("a:t", {}, xmlText(prompt)))),
  );
}
