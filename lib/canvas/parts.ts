import { defaultLength, type MotionKey } from "./motion";
import { newId, type Anim, type Color, type El, type ElOf, type MasterKey, type Slot, type Theme } from "./schema";
import type { IconName } from "./icons";

export type Box = { x: number; y: number; w: number; h: number };
type TextOpts = Partial<Omit<ElOf<"text">, "t" | "id" | "s">>;
type ShapeOpts = Partial<Omit<ElOf<"shape">, "t" | "id" | "s">>;

export const text = (s: string, box: Box, o: TextOpts = {}): ElOf<"text"> => ({ id: newId(), t: "text", s, fs: 24, c: "ink", ...box, ...o });
export const shape = (s: string, box: Box, o: ShapeOpts = {}): ElOf<"shape"> => ({
  id: newId(), t: "shape", shape: "rect", s, fs: 24, c: "ink", fill: "surface", r: 20, ...box, ...o,
});
export const icon = (n: IconName, box: Box, c: Color = "accent"): ElOf<"icon"> => ({ id: newId(), t: "icon", n, c, ...box });

export const fromSlot = (s: Slot): TextOpts => ({ fs: s.fs, c: s.c, b: s.b, al: s.al, va: s.va });
export const heading = (theme: Theme, master: MasterKey, s: string) =>
  text(s, pick(theme.masters[master].title), { ...fromSlot(theme.masters[master].title), role: "title", font: "heading" });
export const lead = (theme: Theme, master: MasterKey, s: string) =>
  text(s, pick(theme.masters[master].body), { ...fromSlot(theme.masters[master].body), role: "subtitle" });
export const pick = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });

export function columns(area: Box, n: number, gap: number): Box[] {
  const w = (area.w - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => ({ x: area.x + i * (w + gap), y: area.y, w, h: area.h }));
}
export const size = (theme: Theme) => Math.min(Math.max(theme.masters.content.body.fs, 20), 28);

export const on = <T extends El>(el: T, k: MotionKey, d: number, an: Partial<Anim> = {}): T => ({ ...el, an: { k, d, t: defaultLength(k, el), ...an } });
