/** PowerPoint・PDF から読み取った「型の下書き」に共通のもの */
import { fontName, MAX_THEME_BYTES, themeSchema, type Master, type MasterKey, type Slot, type Theme } from "@/lib/canvas/schema";

export type BrandDraft = {
  theme: Theme;
  /** 資料の中で使われていた色。画面で選び直すための候補 */
  palette: string[];
  /** 読み取れなかったもの・気を付けること */
  notes: string[];
};
export type Picture = { src: string; w: number; h: number };
/** 切り抜き。元の画像の幅・高さに対する 0〜1 */
export type Crop = { l: number; t: number; r: number; b: number };
/** 画像を小さくして data: にする。ブラウザでは canvas を使い、テストでは差し替える */
export type Raster = (blob: Blob, opts: { max: number; crop?: Crop }) => Promise<Picture | null>;

export class BrandError extends Error {}

export const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);
export const round = (n: number) => Math.round(n * 10) / 10;

/** 書体の名前を、型に入れられる形にする */
export function cleanFont(name: string | null | undefined, fallback = "Noto Sans JP"): string {
  const s = (name ?? "").replace(/[^\p{L}\p{N}\p{M} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return fontName.safeParse(s).success ? s : fallback;
}

export function slot(box: { x: number; y: number; w: number; h: number }, fs: number, c: string, extra: Partial<Slot> = {}): Slot {
  return {
    x: round(clamp(box.x, -200, 1260)), y: round(clamp(box.y, -200, 700)),
    w: round(clamp(box.w, 40, 1400)), h: round(clamp(box.h, 20, 900)),
    fs: Math.round(clamp(fs, 10, 160)), c, ...extra,
  };
}

/** 章の扉が見つからないときの、主役の色を敷いたページ */
export function plainSection(cover: Master, content: Master): Master {
  return {
    bg: "accent", deco: [],
    title: { ...cover.title, x: content.title.x, y: 250, w: 1280 - content.title.x * 2, h: 150, fs: clamp(cover.title.fs, 40, 60), c: "onAccent", va: "bottom", al: "left" },
    body: { ...cover.body, x: content.title.x, y: 420, w: 1280 - content.title.x * 2, h: 90, fs: clamp(cover.body.fs, 18, 28), c: "onAccent", va: "top", al: "left" },
    logo: false, page: false,
  };
}

/** 保存できる大きさに収める。大きい背景から外す */
export function fitSize(theme: Theme, notes: string[]): Theme {
  const size = (t: Theme) => JSON.stringify(t).length;
  let out = theme;
  for (const key of ["section", "cover", "content"] as MasterKey[]) {
    if (size(out) <= MAX_THEME_BYTES * 0.95) break;
    const m = out.masters[key];
    if (!m.image && !m.deco.some((d) => d.t === "image")) continue;
    out = { ...out, masters: { ...out.masters, [key]: { ...m, image: undefined, deco: m.deco.filter((d) => d.t !== "image") } } };
    notes.push("画像が大きすぎるため、一部の背景を外しました。");
  }
  return themeSchema.parse(out);
}
