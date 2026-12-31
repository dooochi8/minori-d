"use client";

import { useRef, useState } from "react";
import { ThemeThumb } from "@/components/deck/SlideView";
import { Choice, ColorField, NumberField, Toggle } from "@/components/editor/fields";
import { contrast, derive } from "@/lib/brand/color";
import { shrinkImage } from "@/lib/canvas/image";
import type { LayoutKey } from "@/lib/canvas/layouts";
import { fontName, type ColorToken, type Master, type MasterKey, type Slot, type Theme } from "@/lib/canvas/schema";
import styles from "./templates.module.css";

const MASTERS: readonly (readonly [MasterKey, string])[] = [["cover", "表紙"], ["section", "章の扉"], ["content", "中のページ"]];
const BIG: Record<MasterKey, LayoutKey> = { cover: "cover", section: "section", content: "bullets" };
const SAMPLES: LayoutKey[] = ["cards", "numbers", "barChart", "table"];
const MAIN: [ColorToken, string][] = [["accent", "主役の色"], ["accent2", "2 番目の色"], ["accent3", "3 番目の色"], ["bg", "背景"], ["ink", "文字"]];
const DETAIL: [ColorToken, string][] = [["surface", "カード"], ["soft", "淡い色"], ["muted", "補足の文字"], ["line", "線"], ["onAccent", "主役の上の文字"]];
const FONTS = ["Noto Sans JP", "Hiragino Sans", "Yu Gothic", "Meiryo", "BIZ UDPGothic", "MS PGothic", "Noto Serif JP", "Yu Mincho", "Hiragino Mincho ProN"];
type Corner = "tl" | "tr" | "bl" | "br";

const cornerOf = (l: { x: number; y: number; w: number; h: number }): Corner =>
  `${l.y + l.h / 2 < 360 ? "t" : "b"}${l.x + l.w / 2 < 640 ? "l" : "r"}` as Corner;
const placeAt = (corner: Corner, w: number, h: number) => ({ x: corner[1] === "l" ? 48 : 1280 - 48 - w, y: corner[0] === "t" ? 32 : 720 - 28 - h, w, h });

type Props = { id: string | null; initial: Theme; palette: string[]; notes: string[]; onClose: (saved: boolean) => void };

/** 型の見本を見ながら、色・書体・ロゴ・背景・見出しの場所を直す */
export function ThemeEditor({ id, initial, palette, notes, onClose }: Props) {
  const [theme, setTheme] = useState(initial);
  const [fonts, setFonts] = useState(initial.fonts);
  const [tab, setTab] = useState<MasterKey>("cover");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const bgRef = useRef<HTMLInputElement>(null);
  const master = theme.masters[tab];
  const { colors, logo } = theme;

  const setColor = (k: ColorToken, v: string) =>
    setTheme((t) => {
      const next = { ...t.colors, [k]: v.toUpperCase() };
      return { ...t, colors: k === "bg" || k === "ink" || k === "accent" ? { ...next, ...derive(next.bg, next.ink, next.accent) } : next };
    });
  const setMaster = (change: Partial<Master>) => setTheme((t) => ({ ...t, masters: { ...t.masters, [tab]: { ...t.masters[tab], ...change } } }));
  const setSlot = (which: "title" | "body", change: Partial<Slot>) => setMaster({ [which]: { ...master[which], ...change } });
  const setFont = (k: "heading" | "body", v: string) => {
    setFonts((f) => ({ ...f, [k]: v }));
    if (fontName.safeParse(v).success) setTheme((t) => ({ ...t, fonts: { ...t.fonts, [k]: v.trim() } }));
  };

  const pick = async (file: File | undefined, apply: (img: { src: string; w: number; h: number }) => void, max: number) => {
    if (!file) return;
    try {
      apply(await shrinkImage(file, max));
    } catch {
      setError("画像を読めませんでした。PNG・JPEG・SVG のどれかを選んでください。");
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(id ? `/api/templates/${id}` : "/api/templates", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...theme, name: theme.name.trim() || "会社の型" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      onClose(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "保存できませんでした。もう一度お試しください。");
      setBusy(false);
    }
  };

  return (
    <div className={styles.studio}>
      <div className={styles.studioHead}>
        <label>
          <span className="sr-only">型の名前</span>
          <input className="field" aria-label="型の名前" value={theme.name} maxLength={60} onChange={(e) => setTheme((t) => ({ ...t, name: e.target.value }))} />
        </label>
        <button type="button" className="btn quiet" onClick={() => onClose(false)}>やめる</button>
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>{busy ? "保存しています…" : "型を保存"}</button>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className={styles.studioBody}>
        <div className={styles.previews}>
          <div className="segmented" role="tablist" aria-label="ページの種類">
            {MASTERS.map(([k, name]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{name}</button>
            ))}
          </div>
          <div className={styles.big} data-testid="theme-preview"><ThemeThumb theme={theme} layout={BIG[tab]} /></div>
          <div className={styles.samples}>
            {SAMPLES.map((k) => <div key={k}><ThemeThumb theme={theme} layout={k} /></div>)}
          </div>
          {notes.length > 0 && (
            <div className="notice">
              <strong>読み取りのメモ</strong>
              <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
        </div>

        <div className={styles.form}>
          <section>
            <h2>色</h2>
            {MAIN.map(([k, name]) => (
              <div key={k} className={styles.color}>
                <label>
                  <input type="color" value={colors[k]} onChange={(e) => setColor(k, e.target.value)} />
                  <span>{name}</span>
                </label>
                <span className={styles.picks}>
                  {palette.map((c) => (
                    <button key={c} type="button" style={{ background: c }} title={c} aria-label={`${name}を ${c} にする`} aria-pressed={colors[k] === c} onClick={() => setColor(k, c)} />
                  ))}
                </span>
              </div>
            ))}
            {contrast(colors.ink, colors.bg) < 4.5 && <p className="notice warn">文字と背景の色が近く、読みにくい組み合わせです。</p>}
            <details>
              <summary>細かい色</summary>
              {DETAIL.map(([k, name]) => (
                <div key={k} className={styles.color}>
                  <label>
                    <input type="color" value={colors[k]} onChange={(e) => setColor(k, e.target.value)} />
                    <span>{name}</span>
                  </label>
                </div>
              ))}
            </details>
          </section>

          <section>
            <h2>書体</h2>
            <datalist id="font-names">{FONTS.map((f) => <option key={f} value={f} />)}</datalist>
            {(["heading", "body"] as const).map((k) => (
              <label key={k} className={styles.line}>
                <span>{k === "heading" ? "見出し" : "本文"}</span>
                <input className="field" list="font-names" value={fonts[k]} maxLength={60} aria-invalid={!fontName.safeParse(fonts[k]).success} onChange={(e) => setFont(k, e.target.value)} />
              </label>
            ))}
            <p className={styles.tip}>見る人のパソコンに入っていない書体は、近い書体で表示されます。</p>
          </section>

          <section>
            <h2>ロゴ</h2>
            <div className={styles.actions}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 手元で読んだ data: の画像 */}
              {logo && <img className={styles.logo} src={logo.src} alt="いまのロゴ" />}
              <button type="button" className="btn sub small" onClick={() => logoRef.current?.click()}>{logo ? "替える" : "画像を選ぶ"}</button>
              {logo && <button type="button" className="btn quiet small" onClick={() => setTheme((t) => ({ ...t, logo: null }))}>外す</button>}
            </div>
            <input ref={logoRef} type="file" accept="image/*" hidden data-testid="logo-file" onChange={(e) => {
              void pick(e.target.files?.[0], ({ src, w, h }) => {
                const f = Math.min(200 / w, 56 / h);
                setTheme((t) => ({
                  ...t,
                  logo: { src, ...placeAt(t.logo ? cornerOf(t.logo) : "tr", Math.round(w * f), Math.round(h * f)) },
                  masters: { ...t.masters, content: { ...t.masters.content, logo: true } },
                }));
              }, 600);
              e.target.value = "";
            }} />
            {logo && (
              <>
                <Choice label="場所" value={cornerOf(logo)} options={[["tl", "左上"], ["tr", "右上"], ["bl", "左下"], ["br", "右下"]]} onChange={(c) => setTheme((t) => t.logo ? { ...t, logo: { ...t.logo, ...placeAt(c, t.logo.w, t.logo.h) } } : t)} />
                <label className={styles.line}>
                  <span>大きさ</span>
                  <input type="range" min={40} max={480} value={Math.round(logo.w)} onChange={(e) => {
                    const w = e.target.valueAsNumber;
                    setTheme((t) => t.logo ? { ...t, logo: { ...t.logo, ...placeAt(cornerOf(t.logo), w, Math.round((w * t.logo.h) / t.logo.w)) } } : t);
                  }} />
                </label>
              </>
            )}
          </section>

          <section>
            <h2>{MASTERS.find(([k]) => k === tab)![1]}</h2>
            <ColorField label="背景の色" value={master.bg} theme={theme} onChange={(bg) => setMaster({ bg })} />
            <div className={styles.actions}>
              <button type="button" className="btn sub small" onClick={() => bgRef.current?.click()}>{master.image ? "背景の画像を替える" : "背景に画像を敷く"}</button>
              {master.image && <button type="button" className="btn quiet small" onClick={() => setMaster({ image: undefined })}>画像を外す</button>}
            </div>
            <input ref={bgRef} type="file" accept="image/*" hidden onChange={(e) => {
              void pick(e.target.files?.[0], ({ src }) => setMaster({ image: src }), 1280);
              e.target.value = "";
            }} />
            {master.deco.length > 0 && (
              <div>
                <span className={styles.label}>飾り（押すと外れます）</span>
                <div className={styles.decos}>
                  {master.deco.map((d) => (
                    <button key={d.id} type="button" title="この飾りを外す" aria-label={`飾り ${d.t === "image" ? "画像" : d.s || "図形"} を外す`} onClick={() => setMaster({ deco: master.deco.filter((x) => x.id !== d.id) })}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- 手元で読んだ data: の画像 */}
                      {d.t === "image" ? <img src={d.src} alt="" /> : d.s ? <span>{d.s.slice(0, 12)}</span> : <i style={{ background: d.fill ? (d.fill.startsWith("#") ? d.fill : colors[d.fill as ColorToken]) : "transparent" }} />}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <ColorField label="見出しの色" value={master.title.c} theme={theme} onChange={(c) => setSlot("title", { c })} />
            <div className={styles.grid}>
              <NumberField label="見出しの大きさ" value={master.title.fs} min={10} max={200} onChange={(fs) => setSlot("title", { fs })} />
              <NumberField label="左" value={master.title.x} min={0} max={1200} onChange={(x) => setSlot("title", { x })} />
              <NumberField label="上" value={master.title.y} min={0} max={700} onChange={(y) => setSlot("title", { y })} />
              <NumberField label="幅" value={master.title.w} min={40} max={1280} onChange={(w) => setSlot("title", { w })} />
              <NumberField label="高さ" value={master.title.h} min={20} max={720} onChange={(h) => setSlot("title", { h })} />
            </div>
            <div className={styles.grid}>
              <NumberField label={tab === "content" ? "本文の大きさ" : "一言の大きさ"} value={master.body.fs} min={10} max={120} onChange={(fs) => setSlot("body", { fs })} />
              <NumberField label="左" value={master.body.x} min={0} max={1200} onChange={(x) => setSlot("body", { x })} />
              <NumberField label="上" value={master.body.y} min={0} max={700} onChange={(y) => setSlot("body", { y })} />
              <NumberField label="幅" value={master.body.w} min={40} max={1280} onChange={(w) => setSlot("body", { w })} />
              <NumberField label="高さ" value={master.body.h} min={20} max={720} onChange={(h) => setSlot("body", { h })} />
            </div>
            <div className={styles.actions}>
              <Toggle label="見出しを太字に" value={!!master.title.b} onChange={(v) => setSlot("title", { b: v || undefined })} />
              {logo && <Toggle label="ロゴを出す" value={master.logo} onChange={(v) => setMaster({ logo: v })} />}
              <Toggle label="ページ番号を出す" value={master.page} onChange={(v) => setMaster({ page: v })} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
