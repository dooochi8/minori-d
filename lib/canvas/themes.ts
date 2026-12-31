/** はじめから入っている型。会社の型は PowerPoint・PDF から作って DB に持つ（lib/brand） */
import type { ElOf, Theme } from "./schema";

type Shape = ElOf<"shape">;
export const deco = (id: string, x: number, y: number, w: number, h: number, fill: Shape["fill"], extra: Partial<Shape> = {}): Shape => ({
  id, t: "shape", shape: "rect", x, y, w, h, fill, s: "", fs: 20, c: "ink", ...extra,
});

const minori: Theme = {
  name: "minori（日だまり）",
  colors: {
    bg: "#FFF3E6", surface: "#FFFFFF", soft: "#FFE3CC", ink: "#3B2A20", muted: "#74604F", line: "#F1DCC6",
    accent: "#A65C3A", onAccent: "#FFFFFF", accent2: "#E8A87C", accent3: "#3D7330",
  },
  fonts: { heading: "Noto Sans JP", body: "Noto Sans JP" },
  logo: null,
  masters: {
    cover: {
      bg: "bg",
      deco: [
        deco("c1", 860, -150, 560, 560, "soft", { shape: "ellipse" }),
        deco("c2", 1010, 230, 420, 420, "accent2", { shape: "ellipse", op: 0.5 }),
        deco("c3", 780, 330, 300, 300, "accent", { shape: "ellipse", op: 0.28 }),
      ],
      title: { x: 96, y: 220, w: 760, h: 180, fs: 64, c: "ink", b: true, va: "bottom" },
      body: { x: 96, y: 424, w: 680, h: 80, fs: 26, c: "muted" },
      logo: true, page: false,
    },
    section: {
      bg: "accent",
      deco: [deco("c1", 900, 300, 620, 620, "accent2", { shape: "ellipse", op: 0.35 })],
      title: { x: 96, y: 250, w: 900, h: 150, fs: 56, c: "onAccent", b: true, va: "bottom" },
      body: { x: 96, y: 420, w: 800, h: 90, fs: 26, c: "onAccent" },
      logo: false, page: false,
    },
    content: {
      bg: "bg",
      deco: [],
      title: { x: 96, y: 56, w: 1088, h: 64, fs: 40, c: "ink", b: true, va: "middle" },
      body: { x: 96, y: 156, w: 1088, h: 488, fs: 26, c: "ink" },
      logo: true, page: true,
    },
  },
};

const plain: Theme = {
  name: "シンプル（白）",
  colors: {
    bg: "#FFFFFF", surface: "#FFFFFF", soft: "#EEF2F6", ink: "#1F2933", muted: "#5B6672", line: "#D9E0E7",
    accent: "#24556B", onAccent: "#FFFFFF", accent2: "#D98E4A", accent3: "#5E8C61",
  },
  fonts: { heading: "Noto Sans JP", body: "Noto Sans JP" },
  logo: null,
  masters: {
    cover: {
      bg: "bg",
      deco: [deco("bar", 96, 196, 72, 8, "accent")],
      title: { x: 96, y: 226, w: 1000, h: 170, fs: 60, c: "ink", b: true, va: "top" },
      body: { x: 96, y: 430, w: 900, h: 80, fs: 26, c: "muted" },
      logo: true, page: false,
    },
    section: {
      bg: "soft",
      deco: [deco("bar", 0, 0, 24, 720, "accent")],
      title: { x: 96, y: 260, w: 1000, h: 130, fs: 54, c: "ink", b: true, va: "bottom" },
      body: { x: 96, y: 410, w: 900, h: 80, fs: 26, c: "muted" },
      logo: false, page: true,
    },
    content: {
      bg: "bg",
      deco: [deco("line", 96, 126, 1088, 2, "line")],
      title: { x: 96, y: 48, w: 1088, h: 68, fs: 38, c: "ink", b: true, va: "middle" },
      body: { x: 96, y: 164, w: 1088, h: 480, fs: 26, c: "ink" },
      logo: true, page: true,
    },
  },
};

const night: Theme = {
  name: "ダーク",
  colors: {
    bg: "#251F1C", surface: "#302824", soft: "#41342D", ink: "#FAF8F5", muted: "#D5CAC2", line: "#62524A",
    accent: "#E8875A", onAccent: "#2C211D", accent2: "#F5C26B", accent3: "#7CB87C",
  },
  fonts: minori.fonts,
  logo: null,
  masters: {
    cover: { ...minori.masters.cover },
    section: { ...minori.masters.section },
    content: { ...minori.masters.content },
  },
};

export const BUILTIN_THEMES: { id: string; theme: Theme }[] = [
  { id: "builtin-minori", theme: minori },
  { id: "builtin-plain", theme: plain },
  { id: "builtin-dark", theme: night },
];
export const DEFAULT_THEME = minori;
