/**
 * 1 枚の JSON を HTML にする。編集画面・ビューア・発表・共有のどれも、必ずこの関数で描く（見た目がずれないように）。
 * 文字は全部エスケープし、色・書体・画像は schema.ts で形を確かめたものだけが入る。
 */
import { CANVAS_OPEN } from "./css";
import { ICONS } from "./icons";
import { COLOR_TOKENS, inFrame, type Color, type El, type ElOf, type SlideDoc, type Theme } from "./schema";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => String(Math.round(n * 100) / 100);
export const cssColor = (c: Color) => (c.startsWith("#") ? c : `var(--t-${c})`);

const FALLBACK = `'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP','Yu Gothic',Meiryo,system-ui,sans-serif`;
const FALLBACK_SERIF = `'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif`;
const isSerif = (name: string) => /明朝|mincho|serif|times|georgia|garamond/i.test(name) && !/sans/i.test(name);
export const fontStack = (name: string) => `'${name.replace(/['"\\]/g, "")}',${isSerif(name) ? FALLBACK_SERIF : FALLBACK}`;

/** 型の色と書体を、スライドの section に付ける CSS の変数にする */
export function themeVars(theme: Theme): string {
  return [
    ...COLOR_TOKENS.map((k) => `--t-${k}:${theme.colors[k]}`),
    `--f-heading:${fontStack(theme.fonts.heading)}`,
    `--f-body:${fontStack(theme.fonts.body)}`,
  ].join(";");
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "grapheme" }) : null;
/** 絵文字を壊さずに 1 文字ずつに分ける */
export const letters = (s: string): string[] =>
  segmenter ? [...segmenter.segment(s)].map((x) => x.segment) : Array.from(s);

/** `**語**` の所だけ強調にする */
function rich(s: string, wrap: (text: string, strong: boolean) => string): string {
  return s
    .split(/\*\*([^*]+)\*\*/)
    .map((part, i) => (part === "" ? "" : wrap(part, i % 2 === 1)))
    .join("");
}
const plainRich = (s: string) => rich(s, (t, strong) => (strong ? `<em>${esc(t)}</em>` : esc(t)));

const NUMBER = /\d[\d,]*(?:\.\d+)?/;

function formatLike(sample: string, value: number): string {
  const decimals = sample.split(".")[1]?.length ?? 0;
  const fixed = value.toFixed(decimals);
  if (!sample.includes(",")) return fixed;
  const [int, frac] = fixed.split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
}

const COUNT_FRAMES = 36;
/** 途中の数を縦に並べた帯。動かすときは 1 行ずつ送り、止まっているときは最後の数が見える */
function countReel(sample: string): string {
  const target = Number(sample.replace(/,/g, ""));
  const frames = Array.from({ length: COUNT_FRAMES + 1 }, (_, i) => {
    const eased = 1 - (1 - i / COUNT_FRAMES) ** 3;
    return i === COUNT_FRAMES ? sample : formatLike(sample, target * eased);
  });
  return `<span class="reel"><span class="size">${esc(sample)}</span><span class="strip" aria-hidden="true">${frames
    .map((f) => `<span>${esc(f)}</span>`)
    .join("")}</span></span>`;
}
/** けたごとの帯。左のけたから順に止まる */
function slotReels(sample: string): string {
  const digits = sample.replace(/\D/g, "").length;
  let i = 0;
  return [...sample]
    .map((ch) => {
      if (!/\d/.test(ch)) return esc(ch);
      i += 1;
      const run = Array.from({ length: 11 }, (_, k) => (Number(ch) + k) % 10);
      run.push(Number(ch));
      const w = digits === 1 ? 1 : 0.55 + (0.45 * i) / digits;
      return `<span class="reel"><span class="size">${ch}</span><span class="strip" style="--w:${num(w)}" aria-hidden="true">${run
        .map((d) => `<span>${d}</span>`)
        .join("")}</span></span>`;
    })
    .join("");
}

/** 文字の中身。動きの種類によって、1 文字ずつ・数字だけ・強調だけを分ける */
function textInner(el: ElOf<"text"> | ElOf<"shape">): string {
  const kind = el.an?.k;
  const lines = el.t === "text" && el.list ? el.s.split("\n") : null;
  let i = 0;
  const one = (s: string): string => {
    if (kind === "type" || kind === "chars") {
      return rich(s, (t, strong) => {
        const chars = letters(t)
          .map((c) => (c === "\n" ? "\n" : `<span class="ch" style="--i:${i++}">${esc(c)}</span>`))
          .join("");
        return strong ? `<em>${chars}</em>` : chars;
      });
    }
    if (kind === "mark") {
      const marked = /\*\*[^*]+\*\*/.test(s) ? s : `**${s}**`;
      return rich(marked, (t, strong) => (strong ? `<em><span class="hl">${esc(t)}</span></em>` : esc(t)));
    }
    if (kind === "count" || kind === "slot") {
      const m = NUMBER.exec(s);
      if (m && m[0].replace(/\D/g, "").length <= 15) {
        const reel = kind === "count" ? countReel(m[0]) : slotReels(m[0]);
        return plainRich(s.slice(0, m.index).replace(/\*\*/g, "")) + reel + plainRich(s.slice(m.index + m[0].length).replace(/\*\*/g, ""));
      }
    }
    return plainRich(s);
  };
  if (lines) return lines.map((l) => `<div class="li">${one(l)}</div>`).join("");
  return `<div>${one(el.s)}</div>`;
}

/** 書いていないときの、そろえと行の高さ。編集画面の入力欄も、これに合わせる */
export const textLayout = (el: ElOf<"text"> | ElOf<"shape">) => ({
  va: el.va ?? (el.t === "shape" ? "middle" : "top"),
  al: el.al ?? (el.t === "shape" ? "center" : "left"),
  big: el.fs >= 32,
});

function textClass(el: ElOf<"text"> | ElOf<"shape">): string {
  const { va, al, big } = textLayout(el);
  return [
    "tx",
    va,
    al,
    el.b ? "bold" : "",
    big ? "big" : "",
    el.font === "heading" ? "heading" : "",
  ].join(" ");
}

function ring(el: ElOf<"ring">): string {
  const label =
    el.an?.k === "count" || el.an?.k === "draw" ? `${countReel(String(el.p))}%` : `${el.p}%`;
  return (
    `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="var(--t-soft)" stroke-width="11"/>` +
    `<circle class="stroke" cx="50" cy="50" r="43" fill="none" stroke="${cssColor(el.c)}" stroke-width="11" stroke-linecap="${el.p > 0 ? "round" : "butt"}" pathLength="100" style="stroke-dasharray:${num(el.p)} 200;--len:${num(el.p)}" transform="rotate(-90 50 50)"${el.p > 0 ? "" : ' opacity="0"'}/></svg>` +
    `<div class="tx middle center bold m-count" style="position:absolute;inset:0;font-size:${num(el.fs)}px;color:var(--t-ink)"><div>${label}</div></div>`
  );
}

const compact = (v: number) => (Number.isInteger(v) ? v.toLocaleString("en-US") : String(Math.round(v * 100) / 100));

function chart(el: ElOf<"chart">): string {
  const { w, h, fs, rows, unit } = el;
  const max = Math.max(...rows.map((r) => r.v), 0) || 1;
  const n = rows.length;
  const color = cssColor(el.c);
  const label = (x: number, y: number, s: string, opts: string) =>
    `<text x="${num(x)}" y="${num(y)}" font-size="${num(fs)}" ${opts}>${esc(s)}</text>`;
  const out: string[] = [];
  if (el.kind === "hbar") {
    const left = Math.min(w * 0.32, Math.max(...rows.map((r) => letters(r.l).length)) * fs + 20);
    const right = fs * 5;
    const row = h / n;
    const thick = Math.min(row * 0.62, 64);
    rows.forEach((r, i) => {
      const y = i * row + (row - thick) / 2;
      const len = Math.max((w - left - right) * (r.v / max), 2);
      out.push(label(left - 16, y + thick / 2 + fs * 0.36, r.l, `text-anchor="end" fill="var(--t-ink)"`));
      out.push(`<rect class="bar across" style="--p:${num(i / n)}" x="${num(left)}" y="${num(y)}" width="${num(len)}" height="${num(thick)}" rx="${num(Math.min(8, thick / 4))}" fill="${color}"/>`);
      out.push(label(left + len + 12, y + thick / 2 + fs * 0.36, compact(r.v) + unit, `class="dot" style="--p:${num(0.3 + i / n / 2)}" font-weight="700" fill="var(--t-ink)"`));
    });
  } else {
    const top = fs * 1.8;
    const bottom = h - fs * 1.9;
    const col = w / n;
    out.push(`<line x1="0" x2="${num(w)}" y1="${num(bottom)}" y2="${num(bottom)}" stroke="var(--t-line)" stroke-width="2"/>`);
    const points = rows.map((r, i) => ({ x: col * (i + 0.5), y: bottom - (bottom - top) * (r.v / max), r }));
    if (el.kind === "bar") {
      const thick = Math.min(col * 0.56, 110);
      points.forEach((p, i) => {
        out.push(`<rect class="bar" style="--p:${num(i / n)}" x="${num(p.x - thick / 2)}" y="${num(p.y)}" width="${num(thick)}" height="${num(Math.max(bottom - p.y, 1))}" rx="${num(Math.min(10, thick / 6))}" fill="${color}"/>`);
      });
    } else {
      out.push(`<polyline class="stroke" pathLength="100" points="${points.map((p) => `${num(p.x)},${num(p.y)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    points.forEach((p, i) => {
      const at = `--p:${num(el.kind === "bar" ? 0.3 + i / n / 2 : n === 1 ? 0 : i / (n - 1))}`;
      if (el.kind === "line") out.push(`<circle class="dot" style="${at}" cx="${num(p.x)}" cy="${num(p.y)}" r="8" fill="var(--t-surface)" stroke="${color}" stroke-width="5"/>`);
      out.push(label(p.x, p.y - fs * 0.7, compact(p.r.v) + unit, `class="dot" style="${at}" text-anchor="middle" font-weight="700" fill="var(--t-ink)"`));
      out.push(label(p.x, h - fs * 0.5, p.r.l, `text-anchor="middle" fill="var(--t-muted)"`));
    });
  }
  return `<svg viewBox="0 0 ${num(w)} ${num(h)}" preserveAspectRatio="none" aria-hidden="true">${out.join("")}</svg>`;
}

/** 部品の中身。返すのは [クラス, スタイル, HTML] */
function body(el: El): [string, string, string] {
  switch (el.t) {
    case "text":
      return [textClass(el), `font-size:${num(el.fs)}px;color:${cssColor(el.c)}`, el.s ? textInner(el) : ""];
    case "shape": {
      const radius = el.shape === "ellipse" ? "50%" : `${num(el.r ?? 0)}px`;
      const style = [
        `font-size:${num(el.fs)}px`,
        `color:${cssColor(el.c)}`,
        `border-radius:${radius}`,
        el.fill ? `background:${cssColor(el.fill)}` : "",
        el.stroke ? `border:2px solid ${cssColor(el.stroke)}` : "",
      ];
      const light = !el.fill || ["surface", "soft", "bg"].includes(el.fill);
      const cls = `${textClass(el)} shape ${el.shape} ${el.s ? "said" : ""} ${el.sh ? "shadow" : ""} ${light ? "" : "onfill"}`;
      return [cls, style.filter(Boolean).join(";"), el.s ? textInner(el) : ""];
    }
    case "image":
      return [`im ${el.fit ?? "cover"}`, `border-radius:${num(el.r ?? 0)}px`, `<img src="${esc(el.src)}" alt="${esc(el.alt ?? "")}">`];
    case "icon":
      return ["", `color:${cssColor(el.c)}`, `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[el.n].map((d) => `<path class="stroke" pathLength="100" d="${d}"/>`).join("")}</svg>`];
    case "table":
      return ["", `font-size:${num(el.fs)}px;color:${cssColor(el.c)}`, `<table>${el.rows
        .map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${plainRich(c)}</th>` : `<td>${plainRich(c)}</td>`)).join("")}</tr>`)
        .join("")}</table>`];
    case "ring":
      return ["", "", ring(el)];
    case "chart":
      return ["", "", chart(el)];
  }
}

type SpotRange = { start: number; end: number };

function motionAttrs(el: El, spot: SpotRange | null): [string, string] {
  const an = el.an;
  if (!an) return ["", ""];
  const vars = [`--d:${num(an.d)}s`, `--t:${num(an.t)}s`];
  if (an.k === "type" || an.k === "chars") {
    const count = "s" in el ? Math.max(letters(el.s.replace(/\*\*|\n/g, "")).length, 1) : 1;
    vars.push(`--step:${(an.t / count).toFixed(4)}s`);
  }
  if (an.k === "count" || el.t === "ring") vars.push(`--n:${COUNT_FRAMES}`);
  if (an.k === "move") vars.push(`--fx:${num(an.fx ?? -200)}px`, `--fy:${num(an.fy ?? 160)}px`);
  if (an.k === "spot" && spot) {
    vars.push(`--ss:${num(spot.start)}s`, `--se:${num(spot.end)}s`);
    // 最初と最後の番では、暗くしてすぐ明るくする動きを省く（ちらつかないように）
    if (an.d - spot.start < 0.01) vars.push("--k1:none");
    if (spot.end - (an.d + an.t) < 0.01) vars.push("--k2:none");
  }
  return [` m m-${an.k}`, vars.join(";")];
}

export function renderElement(el: El, spot: SpotRange | null = null): string {
  const outer = [
    `left:${num(el.x)}px`,
    `top:${num(el.y)}px`,
    `width:${num(el.w)}px`,
    `height:${num(el.h)}px`,
    el.rot ? `transform:rotate(${num(el.rot)}deg)` : "",
    el.op !== undefined && el.op < 1 ? `opacity:${num(el.op)}` : "",
  ];
  const [cls, style, html] = body(el);
  const [motionCls, motionStyle] = motionAttrs(el, spot);
  const inner = [style, motionStyle].filter(Boolean).join(";");
  return `<div class="el" data-id="${esc(el.id)}" style="${outer.filter(Boolean).join(";")}"><div class="${`${cls}${motionCls}`.replace(/\s+/g, " ").trim()}"${inner ? ` style="${inner}"` : ""}>${html}</div></div>`;
}

export function renderSlide(doc: SlideDoc, theme: Theme, page?: number, { editing = false } = {}): string {
  const master = theme.masters[doc.master];
  const spots = doc.els.flatMap((e) => (e.an?.k === "spot" ? [e.an] : []));
  const spot = spots.length
    ? { start: Math.min(...spots.map((a) => a.d)), end: Math.max(...spots.map((a) => a.d + a.t)) }
    : null;
  const parts: string[] = [];
  if (!doc.bg) {
    if (master.image) parts.push(`<img class="back" src="${esc(master.image)}" alt="">`);
    parts.push(...master.deco.map((d) => renderElement({ ...d, id: `deco_${d.id}`.slice(0, 40), an: undefined })));
  }
  if (master.logo && theme.logo) {
    const l = theme.logo;
    parts.push(renderElement({ id: "deco_logo", t: "image", src: l.src, x: l.x, y: l.y, w: l.w, h: l.h, fit: "contain" }));
  }
  parts.push(...doc.els.filter((e) => editing || inFrame(e)).map((e) => renderElement(e, spot)));
  if (master.page && page) parts.push(`<div class="no">${page}</div>`);
  return `${CANVAS_OPEN} style="${themeVars(theme)};background:${cssColor(doc.bg ?? master.bg)}">${parts.join("")}</section>`;
}
