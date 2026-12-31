/**
 * PDF から、会社の型を読み取る。ブラウザの中だけで動かし、元のファイルはどこにも送らない。
 * PDF にはテーマもマスターもないので、ページを描いて、どのページにもある背景・よく使う色・見出しの場所を見つける。
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { canvasToDataUrl } from "@/lib/canvas/image";
import type { Color, ElOf, Master, Theme } from "@/lib/canvas/schema";
import { buildColors, distance, distinct, luminance, tokenize, toRgb } from "./color";
import { BrandError, cleanFont, fitSize, plainSection, round, slot, type BrandDraft } from "./draft";
import { commonPicture, inkIn, isFlat, isVivid, topColors, type Pixels } from "./pixels";

const W = 1280;
const H = 720;
const MAX_PAGES_READ = 10;

type Line = { s: string; x: number; y: number; w: number; fs: number; font: string };
type PageRead = { no: number; plain: Pixels; full: Pixels; lines: Line[] };

async function load(data: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  try {
    // 読み終えるまで使う辞書などは public/pdfjs に置いてある（scripts/copy-pdfjs.mjs）
    const doc = await pdfjs.getDocument({ data, cMapUrl: "/pdfjs/cmaps/", standardFontDataUrl: "/pdfjs/standard_fonts/", wasmUrl: "/pdfjs/wasm/", fontExtraProperties: true }).promise;
    return { pdfjs, doc };
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new BrandError("パスワード付きの PDF は読めません。パスワードを外してから、もう一度お試しください。");
    throw new BrandError("PDF として読めませんでした。");
  }
}

/** PostScript の名前（ABCDEF+YuGothic-Bold）を、CSS で使う名前にする */
export function familyOf(postscript: string): string {
  const name = postscript.replace(/^[A-Z]{6}\+/, "");
  const known: [RegExp, string][] = [
    [/^NotoSans(CJK)?-?jp|^NotoSansJP/i, "Noto Sans JP"], [/^NotoSerif(CJK)?-?jp|^NotoSerifJP/i, "Noto Serif JP"],
    [/^MeiryoUI/i, "Meiryo UI"], [/^Meiryo/i, "Meiryo"], [/^YuGothicUI/i, "Yu Gothic UI"], [/^YuGo/i, "Yu Gothic"], [/^YuMin/i, "Yu Mincho"],
    [/^HiraMin/i, "Hiragino Mincho ProN"], [/^HiraKaku|^HiraginoSans|^HiraginoKaku/i, "Hiragino Sans"],
    [/^MS-?PGothic/i, "MS PGothic"], [/^MS-?Gothic/i, "MS Gothic"], [/^MS-?PMincho/i, "MS PMincho"], [/^BIZ-?UDPGothic/i, "BIZ UDPGothic"], [/^BIZ-?UDGothic/i, "BIZ UDGothic"],
  ];
  const hit = known.find(([re]) => re.test(name));
  if (hit) return hit[1];
  return name.replace(/(PSMT|MT|PS)$/, "").split(/[-,]/)[0].replace(/([a-z])([A-Z])/g, "$1 $2");
}

async function readPage(page: PDFPageProxy, no: number, textOps: Set<number>, fonts: Map<string, number>): Promise<PageRead> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: W / base.width });
  // 16:9 でないページは、縦をスライドの高さに合わせる
  const fy = H / viewport.height;
  const draw = async (withText: boolean): Promise<Pixels> => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    await page.render({
      canvas, canvasContext: ctx, viewport, transform: fy === 1 ? undefined : [1, 0, 0, fy, 0, 0], background: "#FFFFFF",
      ...(withText ? {} : { operationsFilter: (i: number, list: { fnArray: ArrayLike<number> }) => !textOps.has(list.fnArray[i]) }),
    } as Parameters<PDFPageProxy["render"]>[0]).promise;
    return ctx.getImageData(0, 0, W, H).data;
  };
  const full = await draw(true);
  const plain = await draw(false);
  const { items } = await page.getTextContent();
  const lines: Line[] = [];
  for (const it of items) {
    if (!("str" in it) || !it.str.trim()) continue;
    const [a, b, , , e, f] = it.transform as number[];
    const [x, y] = viewport.convertToViewportPoint(e, f);
    const fs = (it.height || Math.hypot(a, b)) * viewport.scale * fy;
    if (Math.abs(b) > Math.abs(a) || fs < 4) continue; // 縦向きに回した文字は見ない
    let font = "";
    try {
      font = (page.commonObjs.get(it.fontName) as { name?: string } | null)?.name ?? "";
    } catch {
      // 描かれなかった書体は、名前が取れない
    }
    if (font) fonts.set(familyOf(font), (fonts.get(familyOf(font)) ?? 0) + it.str.length);
    const top = y * fy - fs * 0.88;
    const w = it.width * viewport.scale;
    const near = lines.find((l) => Math.abs(l.y - top) < fs * 0.4 && Math.abs(l.fs - fs) < fs * 0.2 && x - (l.x + l.w) < fs * 1.5 && x > l.x);
    if (near) {
      near.s += it.str;
      near.w = x + w - near.x;
    } else lines.push({ s: it.str, x, y: top, w, fs, font });
  }
  page.cleanup();
  return { no, full, plain, lines };
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** いちばん大きい文字のまとまり（2 行の見出しも 1 つにする） */
function biggest(lines: Line[]) {
  const top = [...lines].sort((a, b) => b.fs - a.fs)[0];
  if (!top) return null;
  const same = lines.filter((l) => Math.abs(l.fs - top.fs) < top.fs * 0.12 && Math.abs(l.y - top.y) < top.fs * 3.2);
  const x = Math.min(...same.map((l) => l.x));
  const y = Math.min(...same.map((l) => l.y));
  return { x, y, w: Math.max(...same.map((l) => l.x + l.w)) - x, h: Math.max(...same.map((l) => l.y)) + top.fs * 1.3 - y, fs: top.fs, bold: /bold|heavy|black|w[6-9]/i.test(top.font), lines: same };
}

async function toImage(pixels: Pixels): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels), W, H), 0, 0);
  return canvasToDataUrl(canvas, 0.9);
}

export async function readPdf(data: Uint8Array, fileName = "", onPage?: (done: number, total: number) => void): Promise<BrandDraft> {
  const { pdfjs, doc } = await load(data);
  try {
    return await analyze(doc, new Set([pdfjs.OPS.showText, pdfjs.OPS.showSpacedText, pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText]), fileName, onPage);
  } finally {
    await doc.loadingTask.destroy();
  }
}

async function analyze(doc: PDFDocumentProxy, textOps: Set<number>, fileName: string, onPage?: (done: number, total: number) => void): Promise<BrandDraft> {
  const total = Math.min(doc.numPages, MAX_PAGES_READ);
  // 1 ページ目と、残りから等間隔に選ぶ
  const numbers = [...new Set(Array.from({ length: total }, (_, i) => (total === 1 ? 1 : 1 + Math.round((i * (doc.numPages - 1)) / (total - 1)))))];
  const fonts = new Map<string, number>();
  const pages: PageRead[] = [];
  const notes: string[] = [];
  for (const [i, no] of numbers.entries()) {
    const page = await doc.getPage(no);
    if (no === 1) {
      const v = page.getViewport({ scale: 1 });
      if (v.height > v.width) throw new BrandError("縦向きの PDF は、スライドの型にできません。横向きの資料を選んでください。");
      if (Math.abs(v.width / v.height - 16 / 9) > 0.05) notes.push("元のページは 16:9 ではないため、横長に合わせて配置しました。");
    }
    pages.push(await readPage(page, no, textOps, fonts));
    onPage?.(i + 1, numbers.length);
  }

  const paperOf = (p: PageRead) => topColors([p.plain])[0]?.hex ?? "#FFFFFF";
  const [cover, ...others] = pages;
  const inner = others.length ? others : [cover];
  const bg = topColors(inner.map((p) => p.plain))[0]?.hex ?? "#FFFFFF";
  // 章の扉：文字が少なく、大きく、紙の色が違うページ
  const isSection = (p: PageRead) => p.lines.reduce((sum, l) => sum + l.s.length, 0) < 60 && (biggest(p.lines)?.fs ?? 0) > 32 && distance(paperOf(p), bg) > 40;
  const sections = others.filter(isSection);
  const contents = inner.filter((p) => !sections.includes(p));
  const body = contents.length ? contents : inner;

  /* 中のページ */
  const heads = body.flatMap((p) => {
    const h = biggest(p.lines.filter((l) => l.y < H * 0.32));
    return h ? [{ ...h, ink: inkIn(p.full, p.plain, W, h) }] : [];
  });
  const bodyInk = topColors(body.map((p) => {
    const only = new Uint8ClampedArray(p.full.length);
    for (let i = 0; i < only.length; i += 4) {
      const d = Math.abs(p.full[i] - p.plain[i]) + Math.abs(p.full[i + 1] - p.plain[i + 1]) + Math.abs(p.full[i + 2] - p.plain[i + 2]);
      if (d > 150) only.set([p.full[i], p.full[i + 1], p.full[i + 2], 255], i);
    }
    return only;
  }), (c) => !isVivid(c), 1)[0]?.hex ?? (luminance(bg) > 0.4 ? "#222222" : "#FFFFFF");
  const sizes = new Map<number, number>();
  for (const p of body) for (const l of p.lines) if (l.y > H * 0.2) sizes.set(Math.round(l.fs), (sizes.get(Math.round(l.fs)) ?? 0) + l.s.length);
  const bodyFs = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 24;
  const head = heads.length ? { x: median(heads.map((h) => h.x)), y: median(heads.map((h) => h.y)), h: median(heads.map((h) => h.h)), fs: median(heads.map((h) => h.fs)), bold: heads.filter((h) => h.bold).length * 2 >= heads.length, ink: heads[Math.floor(heads.length / 2)].ink } : null;
  if (!head) notes.push("文字を読み取れませんでした。見出しの場所は、標準の位置にしています。");
  const left = Math.min(Math.max(head?.x ?? 80, 24), 400);
  const title = slot({ x: left, y: head?.y ?? 48, w: W - left * 2, h: Math.max(head?.h ?? 64, 48) }, head?.fs ?? 36, head?.ink ?? bodyInk, { va: "middle", al: "left", ...(head?.bold ? { b: true as const } : {}) });

  // どのページにもある背景。1 ページしかないと、どれが共通か分からない
  let image: string | undefined;
  if (body.length >= 2) {
    const shared = commonPicture(body.map((p) => p.plain), toRgb(bg));
    if (!isFlat(shared, toRgb(bg))) image = await toImage(shared);
  } else notes.push("中のページが少ないため、共通の背景は読み取っていません。3 ページ以上ある PDF のほうが、正確に読めます。");
  if (image) notes.push("PDF ではロゴや帯が背景と 1 枚の絵になります。別々に直したいときは、PowerPoint のファイルを使ってください。");

  // どのページにもある文字（社名・コピーライト）と、ページ番号
  const deco: ElOf<"shape">[] = [];
  const repeated = new Map<string, { line: Line; times: number }>();
  let numbered = 0;
  for (const p of body) {
    if (p.lines.some((l) => l.y > H * 0.85 && /^\D{0,3}\d{1,3}(\s*\/\s*\d+)?\D{0,3}$/.test(l.s.trim()))) numbered += 1;
    for (const l of p.lines) {
      const k = `${l.s.trim()}|${Math.round(l.x / 10)}|${Math.round(l.y / 10)}`;
      repeated.set(k, { line: l, times: (repeated.get(k)?.times ?? 0) + 1 });
    }
  }
  for (const { line: l, times } of repeated.values()) {
    if (times < 2 || times < body.length * 0.6 || deco.length >= 6 || /^\d+$/.test(l.s.trim()) || l.fs > 30) continue;
    deco.push({ id: `f${deco.length + 1}`, t: "shape", shape: "rect", fill: null, s: l.s.trim().slice(0, 200), fs: Math.round(l.fs), c: "muted", al: "left", x: round(l.x - 20), y: round(l.y - 12), w: round(l.w + 60), h: round(l.fs * 1.5 + 24) });
  }

  /* 表紙・章の扉 */
  const single = async (p: PageRead, page: boolean): Promise<Master> => {
    const paper = paperOf(p);
    const big = biggest(p.lines);
    const sub = big && biggest(p.lines.filter((l) => !big.lines.includes(l) && l.y > big.y));
    const ink = (big && inkIn(p.full, p.plain, W, big)) ?? (luminance(paper) > 0.4 ? bodyInk : "#FFFFFF");
    const centered = !!big && Math.abs(big.x + big.w / 2 - W / 2) < 40 && big.x > 160;
    const x = centered ? 100 : Math.min(Math.max(big?.x ?? 96, 24), 700);
    const w = centered ? W - 200 : W - x - 80;
    const al = centered ? ("center" as const) : ("left" as const);
    const t = slot({ x, y: (big?.y ?? 260) - 12, w, h: Math.max((big?.h ?? 90) + 24, 100) }, big?.fs ?? 56, ink, { al, va: "middle", ...(big?.bold ? { b: true as const } : {}) });
    return {
      bg: paper as Color,
      image: isFlat(p.plain, toRgb(paper)) ? undefined : await toImage(p.plain),
      deco: [],
      title: t,
      body: slot({ x, y: sub && sub.y > t.y + t.h - 20 ? sub.y - 4 : t.y + t.h + 16, w, h: 80 }, Math.min(sub?.fs ?? 24, 32), (sub && inkIn(p.full, p.plain, W, sub)) ?? ink, { al, va: "top" }),
      logo: false,
      page,
    };
  };

  // 中のページで使っている色を先にする（表紙の写真やグラデーションの色に引っぱられないように）
  const vividIn = (list: PageRead[]) => topColors(list.map((p) => p.full), isVivid).filter((c) => c.share > 0.0005).map((c) => c.hex);
  const vividColors = distinct([...vividIn(body), ...vividIn(pages)].filter((c) => distance(c, bodyInk) > 30), 28);
  const colors = buildColors({ bg, ink: bodyInk, accents: vividColors });
  if (!vividColors.length) notes.push("色を読み取れませんでした。主役の色を選んでください。");
  // 本文は、見出しの次の行が始まる高さから（見出しの下の線に重ねない）
  const under = title.y + title.h;
  const starts = body.flatMap((p) => {
    const ys = p.lines.filter((l) => l.y > under && l.y < H * 0.6).map((l) => l.y);
    return ys.length ? [Math.min(...ys)] : [];
  });
  const from = starts.length ? median(starts) : under + 28;
  const content: Master = {
    bg: bg as Color, image, deco, title,
    body: slot({ x: title.x, y: from, w: title.w, h: 656 - from }, bodyFs, bodyInk),
    logo: false, page: numbered * 2 >= body.length,
  };
  const first = await single(cover, false);
  const section = sections.length ? await single(sections[0], false) : plainSection(first, content);
  const family = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const theme: Theme = {
    name: (fileName.replace(/\.[^.]+$/, "").trim() || "会社の型").slice(0, 60),
    colors,
    fonts: { heading: cleanFont(family), body: cleanFont(family) },
    logo: null,
    masters: { cover: first, section, content },
  };
  return { theme: fitSize(tokenize(theme), notes), palette: distinct([...vividColors, colors.ink, bg], 24).slice(0, 12), notes };
}
