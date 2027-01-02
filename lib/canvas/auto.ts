/**
 * おまかせの動き。AI は呼ばず、位置と大きさだけから決める（同じスライドなら、いつも同じ結果）。
 * 1. 重なっている部品（カードと中の文字など）を 1 組にする
 * 2. 高さのそろった組を、同じ段にまとめる
 * 3. 見出し → 上の段から、左から右へ、の順に時刻を付ける
 */
import { isBigFigure } from "./metrics";
import type { MotionKey } from "./motion";
import { MAX_DELAY, type Anim, type El, type SlideDoc } from "./schema";

type Unit = { els: El[]; x: number; y: number; w: number; h: number; title: boolean };
export type AutoStyle = "flow" | "together";

const area = (e: { w: number; h: number }) => e.w * e.h;
const inside = (a: El, b: El) => {
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
};

export function unitsOf(els: El[]): Unit[] {
  const parent = els.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  els.forEach((a, i) => {
    let best = -1;
    els.forEach((b, j) => {
      if (i === j) return;
      const grouped = !!a.g && a.g === b.g;
      const contained =
        (b.t === "shape" || b.t === "image") && area(b) > area(a) && area(b) < 1280 * 720 * 0.8 && inside(a, b);
      if (grouped) parent[find(i)] = find(j);
      else if (contained && (best < 0 || area(els[best]) > area(b))) best = j;
    });
    if (best >= 0) parent[find(i)] = find(best);
  });
  const groups = new Map<number, El[]>();
  els.forEach((e, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), e]));
  return [...groups.values()].map((g) => {
    const x = Math.min(...g.map((e) => e.x));
    const y = Math.min(...g.map((e) => e.y));
    return {
      els: g,
      x,
      y,
      w: Math.max(...g.map((e) => e.x + e.w)) - x,
      h: Math.max(...g.map((e) => e.y + e.h)) - y,
      title: g.some((e) => e.role === "title"),
    };
  });
}

/** 見出しを先頭に、上の段から順に並べる。段の中は左から右 */
export function rowsOf(units: Unit[]): Unit[][] {
  const rows: Unit[][] = [];
  const rest = [...units].sort((a, b) => a.y - b.y || a.x - b.x);
  const titles = rest.filter((u) => u.title);
  if (titles.length) rows.push(titles);
  for (const u of rest.filter((v) => !v.title)) {
    const row = rows.at(-1);
    const first = row?.[0];
    const overlap = first ? Math.min(first.y + first.h, u.y + u.h) - Math.max(first.y, u.y) : 0;
    if (row && first && !first.title && overlap > Math.min(first.h, u.h) * 0.5) row.push(u);
    else rows.push([u]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

function kindFor(unit: Unit, row: Unit[], style: AutoStyle): MotionKey {
  const main = [...unit.els].sort((a, b) => area(b) - area(a))[0];
  if (unit.title) return style === "flow" ? "rise" : "fade";
  if (main.t === "shape" && main.shape === "arrow") return "wipe";
  if (style === "together") return "up";
  if (main.t === "image") return "zoom";
  if (main.t === "table") return "wipe";
  if (row.length === 2) return unit === row[0] ? "left" : "right";
  return "up";
}

/** 中身ごとに、組と一緒に動かすより似合う動き */
function ownKind(e: El, unit: Unit): MotionKey | null {
  if (e.t === "chart" || e.t === "ring") return "draw";
  if (e.t === "icon" && unit.els.length > 1) return "draw";
  if ((e.t === "text" || e.t === "shape") && !unit.title) {
    if (isBigFigure(e)) return "count";
    if (e.t === "text" && /\*\*[^*]+\*\*/.test(e.s) && unit.els.length === 1) return "mark";
  }
  return null;
}

const round = (n: number) => Math.round(n * 100) / 100;

const STAGED: MotionKey[] = ["hold", "ripple", "move", "spot"];
export const isStaged = (doc: SlideDoc): boolean => doc.els.some((e) => e.an && STAGED.includes(e.an.k));

export function autoAnimate(doc: SlideDoc, style: AutoStyle = "flow"): SlideDoc {
  const rows = rowsOf(unitsOf(doc.els));
  const length = style === "flow" ? 0.7 : 0.9;
  const next = new Map<string, Anim>();
  let at = 0.2;
  for (const row of rows) {
    const gap = style === "flow" ? Math.min(0.28, 1.4 / row.length) : 0;
    let extra = 0;
    row.forEach((unit, i) => {
      const start = at + gap * i;
      const kind = kindFor(unit, row, style);
      for (const e of unit.els) {
        const own = ownKind(e, unit);
        if (own) {
          const t = own === "draw" && e.t === "icon" ? 0.8 : own === "mark" ? 0.8 : 1.4;
          next.set(e.id, { k: own, d: round(start + 0.15), t });
          extra = Math.max(extra, t - length);
        } else next.set(e.id, { k: kind, d: round(start), t: length });
      }
    });
    at += gap * (row.length - 1) + (style === "flow" ? length * 0.6 : length * 0.8) + extra * 0.5;
  }
  // 部品が多くて待ち時間の上限を超えるときは、順番を保ったまま全体を縮める
  const last = Math.max(0, ...[...next.values()].map((a) => a.d));
  const f = last > MAX_DELAY ? MAX_DELAY / last : 1;
  return {
    ...doc,
    els: doc.els.map((e) => {
      const an = next.get(e.id);
      return { ...e, an: an && { ...an, d: Math.min(round(an.d * f), MAX_DELAY) } };
    }),
  };
}

export function clearAnimations(doc: SlideDoc): SlideDoc {
  return { ...doc, els: doc.els.map((e) => ({ ...e, an: undefined })) };
}

/** 全部の時刻を同じ割合で変える。上限に届くときは、順番がつぶれないように枚ごと手前で止める */
export function changeSpeed(doc: SlideDoc, factor: number): SlideDoc {
  const ans = doc.els.flatMap((e) => (e.an ? [e.an] : []));
  if (!ans.length) return doc;
  let f = factor;
  for (const a of ans) {
    if (a.d > 0) f = Math.min(f, MAX_DELAY / a.d);
    f = Math.min(f, 15 / a.t);
  }
  f = Math.max(f, ...ans.map((a) => Math.min(1, 0.2 / a.t)));
  return { ...doc, els: doc.els.map((e) => (e.an ? { ...e, an: { ...e.an, d: round(e.an.d * f), t: round(e.an.t * f) } } : e)) };
}

/** 動きの一覧の 1 行。同じまとまり・同じ動き・同じ時刻の部品を、1 行にする */
export type Clip = { key: string; ids: string[]; an: Anim; label: string };

export function labelOf(e: El): string {
  if ((e.t === "text" || e.t === "shape") && e.s.trim()) return e.s.replace(/\*\*|\n/g, " ").trim().slice(0, 24);
  return { text: "文字", shape: "図形", image: "画像", icon: "アイコン", table: "表", ring: "割合の輪", chart: "グラフ" }[e.t];
}

export function clipsOf(doc: SlideDoc): Clip[] {
  const clips = new Map<string, Clip>();
  for (const e of doc.els) {
    if (!e.an) continue;
    const key = e.g ? `${e.g}|${e.an.k}|${e.an.d}|${e.an.t}` : e.id;
    const found = clips.get(key);
    if (found) {
      found.ids.push(e.id);
      if (["図形", "アイコン"].includes(found.label)) found.label = labelOf(e);
    } else clips.set(key, { key, ids: [e.id], an: e.an, label: labelOf(e) });
  }
  return [...clips.values()].sort((a, b) => a.an.d - b.an.d);
}

/** 動きの順番を入れ替える。時刻の並びは残し、どのまとまりがその時刻を使うかだけを替える */
export function moveClip(doc: SlideDoc, from: number, to: number): SlideDoc {
  const clips = clipsOf(doc);
  if (!clips[from] || !clips[to] || from === to) return doc;
  const first = Math.min(from, to);
  const tied = Math.abs(clips[from].an.d - clips[to].an.d) < 0.05;
  const times = clips.map((c, i) => (tied && i > first ? round(c.an.d + 0.2) : c.an.d));
  const order = [...clips];
  order.splice(to, 0, ...order.splice(from, 1));
  const at = new Map(order.flatMap((c, i) => c.ids.map((id) => [id, Math.min(times[i], MAX_DELAY)] as const)));
  return {
    ...doc,
    els: doc.els.map((e) => {
      const d = at.get(e.id);
      return e.an && d !== undefined ? { ...e, an: { ...e.an, d } } : e;
    }),
  };
}
