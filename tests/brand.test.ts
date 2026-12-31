// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, test } from "vitest";
import { buildColors, contrast, derive, tokenize } from "@/lib/brand/color";
import { BrandError, cleanFont, type Raster } from "@/lib/brand/draft";
import { familyOf } from "@/lib/brand/pdf";
import { commonPicture, isFlat, topColors } from "@/lib/brand/pixels";
import { readPptx } from "@/lib/brand/pptx";
import { themeSchema } from "@/lib/canvas/schema";
import { DEFAULT_THEME } from "@/lib/canvas/themes";

const sample = new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx"));
const seen: string[] = [];
const raster: Raster = async (blob) => {
  seen.push(blob.type);
  return { src: "data:image/png;base64,AAAA", w: 10, h: 10 };
};
/** 見本の中のファイルを書き換えて、別の PowerPoint にする */
const edit = (change: (files: Record<string, Uint8Array>) => void) => {
  const files = unzipSync(sample);
  change(files);
  return zipSync(files);
};

describe("PowerPoint を読む", () => {
  test("色・書体・ロゴ・見出しの場所を読み取る", async () => {
    const { theme } = await readPptx(sample, raster, "架空の会社.pptx");
    themeSchema.parse(theme);
    expect(theme.name).toBe("架空の会社");
    expect(theme.colors).toMatchObject({ bg: "#FFFFFF", ink: "#18343C", accent: "#007A5E", accent2: "#F2A61E" });
    expect(theme.fonts).toEqual({ heading: "Noto Sans JP", body: "Noto Sans JP" });
    // ロゴ：右上、幅 1.7 インチ
    expect(theme.logo?.x).toBeCloseTo(1075, 0);
    expect(theme.logo?.w).toBeCloseTo(163, 0);
    const { cover, section, content } = theme.masters;
    expect([cover.logo, section.logo, content.logo]).toEqual([false, false, true]);
    // 28pt の見出しは、1280×720 では約 37px
    expect(content.title).toMatchObject({ fs: 37, b: true, c: "ink", va: "middle" });
    expect(cover.title).toMatchObject({ fs: 59, c: "onAccent" });
    expect(cover.image).toBeTruthy();
    expect(section.bg).toBe("accent2");
    // 左の帯・見出しの下の線・コピーライト
    expect(content.deco.map((d) => (d.t === "shape" ? d.s || d.fill : d.t))).toEqual(expect.arrayContaining(["accent", "accent2", "© Sample Trading Co."]));
    expect(content.deco).toHaveLength(3);
  });
  test("スライドの文章は、型に入らない", async () => {
    const text = JSON.stringify(await readPptx(sample, raster, "a.pptx"));
    for (const word of ["中期計画", "経営企画部", "売上", "予算の承認"]) expect(text).not.toContain(word);
  });
  test("スライドが 1 枚もないテンプレート（.potx）も読める", async () => {
    const bytes = edit((f) => {
      f["ppt/presentation.xml"] = strToU8(new TextDecoder().decode(f["ppt/presentation.xml"]).replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, ""));
    });
    const { theme } = await readPptx(bytes, raster, "t.potx");
    expect(theme.colors.accent).toBe("#007A5E");
    expect(theme.masters.section.bg).toBe("accent2");
  });
  test.each(["slideLayout4.xml", "slideLayout5.xml"])("本文の枠が 2 つ以上あるレイアウト（%s）でも読める", async (layout) => {
    const bytes = edit((f) => {
      for (const name of Object.keys(f)) {
        if (/^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(name) && !name.endsWith("/slide1.xml.rels")) {
          f[name] = strToU8(new TextDecoder().decode(f[name]).replace(/slideLayout\d+\.xml/, layout));
        }
      }
    });
    const { theme } = await readPptx(bytes, raster, "t.pptx");
    themeSchema.parse(theme);
    expect(theme.masters.content.body.w).toBeGreaterThan(300);
  });
  test("読めない画像（EMF）は外して、知らせる", async () => {
    const bytes = edit((f) => {
      const rels = "ppt/slideMasters/_rels/slideMaster1.xml.rels";
      f[rels] = strToU8(new TextDecoder().decode(f[rels]).replace(/media\/[^"]+\.png/, "media/logo.emf"));
      f["ppt/media/logo.emf"] = strToU8("emf");
    });
    const { theme, notes } = await readPptx(bytes, raster, "t.pptx");
    expect(theme.logo).toBeNull();
    expect(notes.join()).toContain("ロゴ");
  });
  test("違うファイル・古い形式は、理由を出して断る", async () => {
    await expect(readPptx(strToU8("これは違う"), raster)).rejects.toThrow(BrandError);
    await expect(readPptx(zipSync({ "a.txt": strToU8("a") }), raster)).rejects.toThrow("読めませんでした");
    await expect(readPptx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), raster)).rejects.toThrow(".pptx として保存");
  });
});

describe("色を組む", () => {
  test("どんな色からでも、文字が読める組み合わせになる", () => {
    for (const bg of ["#FFFFFF", "#101820", "#FFE600", "#7F7F7F", "#0033AA"]) {
      for (const ink of ["#FFFFFF", "#000000", "#888888"]) {
        const c = buildColors({ bg, ink, accents: ["#FFEE00", "#0A64FF"] });
        const best = Math.max(contrast("#FFFFFF", bg), contrast("#000000", bg));
        expect(contrast(c.ink, bg)).toBeGreaterThanOrEqual(Math.min(7, best) - 0.01);
        expect(contrast(c.muted, bg)).toBeGreaterThanOrEqual(Math.min(4.5, best) - 0.01);
        expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(3);
      }
    }
  });
  test("暗い背景では、カードは背景より少し明るい色にする", () => {
    expect(derive("#101820", "#FFFFFF", "#0A64FF").surface).not.toBe("#FFFFFF");
  });
  test("灰色の本文は、読みやすく直しても「文字の色」のままなので、型を替えると一緒に替わる", () => {
    const { content } = DEFAULT_THEME.masters;
    const colors = { ...DEFAULT_THEME.colors, ...buildColors({ bg: "#FFFFFF", ink: "#8A8A8A", accents: ["#0A64FF"] }) };
    const t = tokenize({ ...DEFAULT_THEME, colors, masters: { ...DEFAULT_THEME.masters, content: { ...content, body: { ...content.body, c: "#8A8A8A" } } } });
    expect(t.masters.content.body.c).toBe("ink");
  });
  test("型の色と同じ値は、名前に置きかわる", () => {
    const t = tokenize({ ...DEFAULT_THEME, masters: { ...DEFAULT_THEME.masters, section: { ...DEFAULT_THEME.masters.section, bg: DEFAULT_THEME.colors.accent } } });
    expect(t.masters.section.bg).toBe("accent");
  });
});

describe("PDF の計算", () => {
  const page = (dots: [number, number[]][]) => {
    const d = new Uint8ClampedArray(100 * 4).fill(255);
    for (const [i, c] of dots) d.set([...c, 255], i * 4);
    return d;
  };
  test("6 割以上のページにある絵だけを残す", () => {
    const band: [number, number[]] = [0, [0, 122, 94]];
    const out = commonPicture([page([band, [5, [9, 9, 9]]]), page([band]), page([band, [7, [200, 0, 0]]])], [255, 255, 255]);
    expect(Array.from(out.slice(0, 3))).toEqual([0, 122, 94]);
    expect(Array.from(out.slice(20, 23))).toEqual([255, 255, 255]);
    expect(isFlat(out, [255, 255, 255])).toBe(false);
    expect(isFlat(page([]), [255, 255, 255])).toBe(true);
  });
  test("よく使う色を多い順に返す", () => {
    expect(topColors([page([[1, [0, 122, 94]], [2, [0, 122, 94]], [3, [242, 166, 30]]])], undefined, 1).map((c) => c.hex)).toEqual(["#FFFFFF", "#007A5E", "#F2A61E"]);
  });
  test("書体の名前", () => {
    expect(familyOf("ABCDEF+YuGothic-Bold")).toBe("Yu Gothic");
    expect(familyOf("ABCDEF+NotoSansCJKjp-Regular")).toBe("Noto Sans JP");
    expect(familyOf("ArialMT")).toBe("Arial");
    expect(cleanFont("ＭＳ Ｐゴシック")).toBe("ＭＳ Ｐゴシック");
    expect(cleanFont("a';}body{")).toBe("a body");
  });
});
