import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { CELL, LINE_HEIGHT, LIST, SAID } from "./metrics";
import { FONT, type El, type ElOf, type SlideDoc } from "./schema";

type TextEl = ElOf<"text"> | ElOf<"shape">;

/** 書いていないときの、そろえと行の高さ。描く所と、編集画面の入力欄で同じにする */
export const textLayout = (el: TextEl) => ({
  va: el.va ?? (el.t === "shape" ? "middle" : "top"),
  al: el.al ?? (el.t === "shape" ? "center" : "left"),
  big: el.fs >= 32,
});

/** 折り返したあとの行数。英数字は、全角のおよそ 6 割の幅とみなす */
function linesIn(s: string, fs: number, width: number): number {
  const em = (line: string) => [...line].reduce((n, c) => n + (c.charCodeAt(0) < 0x80 ? 0.6 : 1), 0);
  return s.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil((em(line) * fs) / Math.max(width, fs))), 0);
}

/** 箱から上と下にあふれる、おおよその高さ */
function overflow(e: El): { up: number; down: number } {
  if (e.t === "table") {
    const height = e.rows.reduce((sum, row) => {
      const width = e.w / row.length - e.fs * CELL.x * 2;
      return sum + (Math.max(...row.map((cell) => linesIn(cell, e.fs, width))) * LINE_HEIGHT.body + CELL.y * 2) * e.fs;
    }, 0);
    return { up: 0, down: Math.max(0, height - e.h) };
  }
  if ((e.t !== "text" && e.t !== "shape") || !e.s) return { up: 0, down: 0 };
  const { va, big } = textLayout(e);
  const pad = e.t === "shape" ? { x: SAID.x * 2, y: SAID.y * 2 } : { x: 0, y: 0 };
  const gaps = e.t === "text" && e.list ? (e.s.split("\n").length - 1) * e.fs * LIST.gap : 0;
  const indent = e.t === "text" && e.list ? e.fs * LIST.indent : 0;
  const height = linesIn(e.s, e.fs, e.w - pad.x - indent) * e.fs * (big ? LINE_HEIGHT.big : LINE_HEIGHT.body) + gaps + pad.y;
  const over = Math.max(0, height - e.h);
  return va === "top" ? { up: 0, down: over } : va === "bottom" ? { up: over, down: 0 } : { up: over / 2, down: over / 2 };
}

/**
 * スライドの枠の中に見える部品か。枠の外によけた下書きを、発表や共有の HTML・目次に出さないために使う。
 * 箱からあふれて枠に入る文字と、枠の外から動いてくる部品は、見えるものとして扱う。
 */
export function inFrame(e: El): boolean {
  if (e.an?.k === "move") return true;
  const { up, down } = overflow(e);
  const angle = ((e.rot ?? 0) * Math.PI) / 180;
  const [cx, cy] = [e.x + e.w / 2, e.y + e.h / 2];
  const corners = [-e.w / 2, e.w / 2].flatMap((x) =>
    [-e.h / 2 - up, e.h / 2 + down].map((y) => ({
      x: cx + x * Math.cos(angle) - y * Math.sin(angle),
      y: cy + x * Math.sin(angle) + y * Math.cos(angle),
    })),
  );
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return Math.max(...xs) > 0 && Math.min(...xs) < SLIDE_WIDTH && Math.max(...ys) > 0 && Math.min(...ys) < SLIDE_HEIGHT;
}

type Box = Pick<El, "x" | "y" | "w" | "h">;
export function boundsOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** 目次に出す名前。見出しの部品 → いちばん大きい文字。文字がなければ空 */
export function slideHeading(doc: SlideDoc): string {
  const plain = (s: string) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  const texts = doc.els.filter((e): e is ElOf<"text"> => e.t === "text" && plain(e.s) !== "" && inFrame(e));
  const title = texts.find((e) => e.role === "title") ?? [...texts].sort((a, b) => b.fs - a.fs)[0];
  return title ? plain(title.s) : "";
}
/** 名前のないスライドは、並びの番号で呼ぶ。番号は並べ替えで変わるので、保存せずに出すときに付ける */
export const slideName = (heading: string, index: number) => heading || `ページ ${index}`;

export function scaled(el: El, by: number, x: number, y: number): El {
  const next: El = { ...el, x, y, w: el.w * by, h: el.h * by };
  if ("fs" in next) next.fs = Math.max(Math.round(next.fs * by * 10) / 10, FONT.min);
  if ("r" in next && next.r !== undefined) next.r *= by;
  if (next.an?.k === "move") next.an = { ...next.an, fx: (next.an.fx ?? 0) * by, fy: (next.an.fy ?? 0) * by };
  return next;
}
