import { mix } from "@/lib/brand/color";
import type { Color, ColorToken, Theme } from "@/lib/canvas/schema";
import { percent, tag } from "./xml";

const SCHEME: Partial<Record<ColorToken, string>> = {
  ink: "tx1", bg: "bg1", muted: "tx2", soft: "bg2", accent: "accent1", accent2: "accent2", accent3: "accent3",
};

export const hexOf = (c: Color, theme: Theme): string => (c.startsWith("#") ? c : theme.colors[c as ColorToken]);
const rgb = (hex: string) => hex.slice(1).toUpperCase();

export function paint(c: Color, theme: Theme, alpha = 1): string {
  const fade = alpha < 1 ? [tag("a:alpha", { val: percent(alpha) })] : [];
  const followsPaper = c === "surface" && theme.colors.surface.toUpperCase() === theme.colors.bg.toUpperCase();
  const slot = SCHEME[(followsPaper ? "bg" : c) as ColorToken];
  return slot ? tag("a:schemeClr", { val: slot }, ...fade) : tag("a:srgbClr", { val: rgb(hexOf(c, theme)) }, ...fade);
}

export const solid = (c: Color, theme: Theme, alpha = 1) => tag("a:solidFill", {}, paint(c, theme, alpha));

export function colorScheme(theme: Theme): string {
  const { ink, bg, muted, soft, accent, accent2, accent3 } = theme.colors;
  const slots: Record<string, string> = {
    dk1: ink, lt1: bg, dk2: muted, lt2: soft, accent1: accent, accent2, accent3,
    accent4: mix(accent, ink, 0.4), accent5: mix(accent2, ink, 0.4), accent6: mix(accent3, bg, 0.4),
    hlink: accent, folHlink: muted,
  };
  return tag("a:clrScheme", { name: theme.name }, ...Object.entries(slots).map(([k, v]) => tag(`a:${k}`, {}, tag("a:srgbClr", { val: rgb(v) }))));
}
