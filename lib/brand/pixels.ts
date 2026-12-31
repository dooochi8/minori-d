/** PDF のページを描いた画素から、共通の背景と色を取り出す計算。画面には触らないので、テストで確かめられる */
import { distance, toHex, vivid, type Rgb } from "./color";

/** RGBA が並んだ画素 */
export type Pixels = Uint8ClampedArray;

const key = (d: Pixels, i: number) => ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);

/** よく使われている色を、多い順に返す。近い色は 1 つにまとめる */
export function topColors(pages: Pixels[], keep: (hex: string) => boolean = () => true, step = 4): { hex: string; share: number }[] {
  const bins = new Map<number, [number, number, number, number]>();
  let total = 0;
  for (const d of pages) {
    for (let i = 0; i < d.length; i += 4 * step) {
      if (d[i + 3] < 128) continue;
      total += 1;
      const k = key(d, i);
      const b = bins.get(k);
      if (b) {
        b[0] += d[i];
        b[1] += d[i + 1];
        b[2] += d[i + 2];
        b[3] += 1;
      } else bins.set(k, [d[i], d[i + 1], d[i + 2], 1]);
    }
  }
  const out: { hex: string; share: number }[] = [];
  for (const [r, g, b, n] of [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, 400)) {
    const hex = toHex([r / n, g / n, b / n] as Rgb);
    if (!keep(hex)) continue;
    const near = out.find((o) => distance(o.hex, hex) < 28);
    if (near) near.share += n / total;
    else out.push({ hex, share: n / total });
  }
  return out.sort((a, b) => b.share - a.share);
}

export const isVivid = (hex: string) => vivid(hex) > 0.2;

/** 6 割以上のページで同じ色の画素だけを残し、ほかは紙の色で埋める */
export function commonPicture(pages: Pixels[], paper: Rgb): Pixels {
  const out = new Uint8ClampedArray(pages[0].length);
  const need = Math.max(2, Math.ceil(pages.length * 0.6));
  for (let i = 0; i < out.length; i += 4) {
    let from = -1;
    for (let a = 0; a <= pages.length - need && from < 0; a++) {
      let same = 0;
      for (const p of pages) {
        if (Math.abs(p[i] - pages[a][i]) + Math.abs(p[i + 1] - pages[a][i + 1]) + Math.abs(p[i + 2] - pages[a][i + 2]) <= 24) same += 1;
      }
      if (same >= need) from = a;
    }
    out[i] = from < 0 ? paper[0] : pages[from][i];
    out[i + 1] = from < 0 ? paper[1] : pages[from][i + 1];
    out[i + 2] = from < 0 ? paper[2] : pages[from][i + 2];
    out[i + 3] = 255;
  }
  return out;
}

/** ほぼ 1 色か。1 色なら、画像を持たずに色だけにする */
export function isFlat(d: Pixels, paper: Rgb): boolean {
  let off = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.abs(d[i] - paper[0]) + Math.abs(d[i + 1] - paper[1]) + Math.abs(d[i + 2] - paper[2]) > 24) off += 1;
  }
  return off < (d.length / 4) * 0.0004;
}

type Box = { x: number; y: number; w: number; h: number };
/** 文字ありと文字なしの差から、その範囲の文字の色を求める */
export function inkIn(withText: Pixels, without: Pixels, width: number, box: Box): string | null {
  const height = withText.length / 4 / width;
  const picked: number[] = [];
  for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(height, box.y + box.h); y++) {
    for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(width, box.x + box.w); x++) {
      const i = (y * width + x) * 4;
      if (Math.abs(withText[i] - without[i]) + Math.abs(withText[i + 1] - without[i + 1]) + Math.abs(withText[i + 2] - without[i + 2]) < 150) continue;
      picked.push(withText[i], withText[i + 1], withText[i + 2], 255);
    }
  }
  return picked.length ? topColors([Uint8ClampedArray.from(picked)], undefined, 1)[0].hex : null;
}
