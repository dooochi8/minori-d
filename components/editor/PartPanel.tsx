"use client";

import { ICON_NAMES, type IconName } from "@/lib/canvas/icons";
import { MASTER_KEYS, newId, type El, type ElOf, type MasterKey, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { Choice, ColorField, NumberField, Toggle } from "./fields";
import { editEls } from "./useEditor";
import styles from "./editor.module.css";

type Props = {
  doc: SlideDoc;
  theme: Theme;
  selected: string[];
  onSlide: (change: (d: SlideDoc) => SlideDoc, key?: string) => void;
};

const MASTER_NAMES: Record<MasterKey, string> = { cover: "表紙", section: "章の扉", content: "中のページ" };

/** 重なりの順番を変える。後ろにあるものほど手前に出る */
function restack(doc: SlideDoc, ids: string[], to: "front" | "back"): SlideDoc {
  const picked = doc.els.filter((e) => ids.includes(e.id));
  const rest = doc.els.filter((e) => !ids.includes(e.id));
  return { ...doc, els: to === "front" ? [...rest, ...picked] : [...picked, ...rest] };
}

function align(doc: SlideDoc, ids: string[], how: "left" | "center" | "right" | "top" | "middle" | "bottom" | "spreadX"): SlideDoc {
  const els = doc.els.filter((e) => ids.includes(e.id));
  const x1 = Math.min(...els.map((e) => e.x));
  const x2 = Math.max(...els.map((e) => e.x + e.w));
  const y1 = Math.min(...els.map((e) => e.y));
  const y2 = Math.max(...els.map((e) => e.y + e.h));
  const at = new Map<string, Partial<El>>();
  if (how === "spreadX") {
    const sorted = [...els].sort((a, b) => a.x - b.x);
    const gap = (x2 - x1 - sorted.reduce((n, e) => n + e.w, 0)) / Math.max(sorted.length - 1, 1);
    let x = x1;
    for (const e of sorted) {
      at.set(e.id, { x: Math.round(x) });
      x += e.w + gap;
    }
  } else {
    for (const e of els) {
      at.set(e.id, {
        left: { x: x1 }, center: { x: Math.round((x1 + x2 - e.w) / 2) }, right: { x: x2 - e.w },
        top: { y: y1 }, middle: { y: Math.round((y1 + y2 - e.h) / 2) }, bottom: { y: y2 - e.h },
      }[how]);
    }
  }
  return { ...doc, els: doc.els.map((e) => (at.has(e.id) ? ({ ...e, ...at.get(e.id) } as El) : e)) };
}

export function PartPanel({ doc, theme, selected, onSlide }: Props) {
  const els = doc.els.filter((e) => selected.includes(e.id));

  if (els.length === 0) {
    return (
      <div className={styles.panelBody}>
        <h3>このスライド</h3>
        <Choice
          label="種類"
          value={doc.master}
          options={MASTER_KEYS.map((k) => [k, MASTER_NAMES[k]] as const)}
          onChange={(master) => onSlide((d) => ({ ...d, master }))}
        />
        <ColorField
          label="背景（なしにすると、型の背景）"
          value={doc.bg ?? null}
          theme={theme}
          none={() => onSlide((d) => ({ ...d, bg: undefined }))}
          onChange={(bg) => onSlide((d) => ({ ...d, bg }), "bg")}
        />
        <p className={styles.tip}>部品をクリックすると、色や大きさを変えられます。ダブルクリックで文字を直せます。</p>
      </div>
    );
  }

  const ids = els.map((e) => e.id);
  const patch = <T extends El>(change: Partial<T>, key?: string) =>
    onSlide(editEls(ids, (e) => ({ ...e, ...change }) as El), key && `${key}:${ids.join()}`);
  const texts = els.filter((e): e is ElOf<"text"> | ElOf<"shape"> => e.t === "text" || e.t === "shape");
  const one = els.length === 1 ? els[0] : null;
  const grouped = els.length > 1 && els.every((e) => e.g && e.g === els[0].g);
  // 文字の欄は、文字のある部品だけに効かせる（カードと文字をまとめて選んだときのため）
  const patchText = (change: Partial<ElOf<"text">>, key?: string) =>
    onSlide(editEls(texts.map((e) => e.id), (e) => ({ ...e, ...change }) as El), key && `${key}:${ids.join()}`);

  return (
    <div className={styles.panelBody}>
      {els.length > 1 && (
        <section className={styles.block}>
          <h3>{els.length} 個を選んでいます</h3>
          <div className={styles.row}>
            {grouped ? (
              <button type="button" className="btn sub small" onClick={() => patch({ g: undefined })}>ばらす</button>
            ) : (
              <button type="button" className="btn sub small" onClick={() => patch({ g: newId("g") })}>まとめる</button>
            )}
            {(
              [["left", "左そろえ"], ["center", "左右中央"], ["right", "右そろえ"], ["top", "上そろえ"], ["middle", "上下中央"], ["bottom", "下そろえ"], ["spreadX", "横に等間隔"]] as const
            ).map(([k, name]) => (
              <button key={k} type="button" className="btn quiet small" onClick={() => onSlide((d) => align(d, ids, k))}>{name}</button>
            ))}
          </div>
        </section>
      )}

      {texts.length > 0 && (
        <section className={styles.block}>
          <h3>文字</h3>
          {one && (one.t === "text" || one.t === "shape") && (
            <label>
              <span className="sr-only">文字</span>
              <textarea className="field" rows={3} value={one.s} onChange={(e) => patchText({ s: e.target.value }, "s")} />
              <span className={styles.tip}>**語** と書いた所は色が付きます。</span>
            </label>
          )}
          <div className={styles.row}>
            <NumberField label="大きさ" value={texts[0].fs} min={6} max={400} onChange={(fs) => patchText({ fs }, "fs")} />
            <Toggle label="太字" value={!!texts[0].b} onChange={(v) => patchText({ b: v || undefined })} />
            {one?.t === "text" && <Toggle label="箇条書き" value={!!one.list} onChange={(v) => patchText({ list: v || undefined })} />}
          </div>
          <ColorField label="文字の色" value={texts[0].c} theme={theme} onChange={(c) => patchText({ c }, "c")} />
          <Choice label="左右" value={texts[0].al ?? (texts[0].t === "shape" ? "center" : "left")} options={[["left", "左"], ["center", "中央"], ["right", "右"]]} onChange={(al) => patchText({ al })} />
          <Choice label="上下" value={texts[0].va ?? (texts[0].t === "shape" ? "middle" : "top")} options={[["top", "上"], ["middle", "中央"], ["bottom", "下"]]} onChange={(va) => patchText({ va })} />
        </section>
      )}

      {one?.t === "shape" && (
        <section className={styles.block}>
          <h3>図形</h3>
          <Choice label="形" value={one.shape} options={[["rect", "四角"], ["ellipse", "丸"], ["arrow", "矢印"]]} onChange={(shape) => patch<ElOf<"shape">>({ shape })} />
          <ColorField label="塗り" value={one.fill} theme={theme} none={() => patch<ElOf<"shape">>({ fill: null })} onChange={(fill) => patch<ElOf<"shape">>({ fill }, "fill")} />
          <ColorField label="枠線" value={one.stroke ?? null} theme={theme} none={() => patch<ElOf<"shape">>({ stroke: undefined })} onChange={(stroke) => patch<ElOf<"shape">>({ stroke }, "stroke")} />
          <div className={styles.row}>
            <NumberField label="角の丸み" value={one.r ?? 0} min={0} max={400} onChange={(r) => patch<ElOf<"shape">>({ r }, "r")} />
            <Toggle label="影" value={!!one.sh} onChange={(v) => patch<ElOf<"shape">>({ sh: v || undefined })} />
          </div>
        </section>
      )}

      {one?.t === "image" && (
        <section className={styles.block}>
          <h3>画像</h3>
          <Choice label="収め方" value={one.fit ?? "cover"} options={[["cover", "枠いっぱい"], ["contain", "全体を見せる"]]} onChange={(fit) => patch<ElOf<"image">>({ fit })} />
          <NumberField label="角の丸み" value={one.r ?? 0} min={0} max={400} onChange={(r) => patch<ElOf<"image">>({ r }, "r")} />
          <label>
            <span className={styles.fieldLabel}>画像の説明（読み上げ用）</span>
            <input className="field" value={one.alt ?? ""} maxLength={300} onChange={(e) => patch<ElOf<"image">>({ alt: e.target.value }, "alt")} />
          </label>
        </section>
      )}

      {one?.t === "icon" && (
        <section className={styles.block}>
          <h3>アイコン</h3>
          <label>
            <span className={styles.fieldLabel}>絵</span>
            <select className="field" value={one.n} onChange={(e) => patch<ElOf<"icon">>({ n: e.target.value as IconName })}>
              {ICON_NAMES.map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </section>
      )}
      {one && (one.t === "icon" || one.t === "ring" || one.t === "chart") && (
        <ColorField label="色" value={one.c} theme={theme} onChange={(c) => patch<ElOf<"icon">>({ c }, "c")} />
      )}

      {one?.t === "ring" && (
        <div className={styles.row}>
          <NumberField label="割合（%）" value={one.p} min={0} max={100} onChange={(p) => patch<ElOf<"ring">>({ p }, "p")} />
          <NumberField label="文字の大きさ" value={one.fs} min={6} max={200} onChange={(fs) => patch<ElOf<"ring">>({ fs }, "fs")} />
        </div>
      )}
      {one?.t === "table" && <TableFields key={one.id} el={one} onChange={(c, k) => patch<ElOf<"table">>(c, k)} />}
      {one?.t === "chart" && <ChartFields key={one.id} el={one} onChange={(c, k) => patch<ElOf<"chart">>(c, k)} />}

      <section className={styles.block}>
        <h3>場所と重なり</h3>
        {one && (
          <div className={styles.grid4}>
            <NumberField label="左" value={one.x} onChange={(x) => patch({ x }, "x")} />
            <NumberField label="上" value={one.y} onChange={(y) => patch({ y }, "y")} />
            <NumberField label="幅" value={one.w} min={1} onChange={(w) => patch({ w }, "w")} />
            <NumberField label="高さ" value={one.h} min={1} onChange={(h) => patch({ h }, "h")} />
            <NumberField label="回転" value={one.rot ?? 0} min={-360} max={360} onChange={(rot) => patch({ rot: rot || undefined }, "rot")} />
            <NumberField label="濃さ %" value={(one.op ?? 1) * 100} min={0} max={100} onChange={(p) => patch({ op: p >= 100 ? undefined : p / 100 }, "op")} />
          </div>
        )}
        <div className={styles.row}>
          <button type="button" className="btn quiet small" onClick={() => onSlide((d) => restack(d, ids, "front"))}>いちばん手前</button>
          <button type="button" className="btn quiet small" onClick={() => onSlide((d) => restack(d, ids, "back"))}>いちばん奥</button>
        </div>
      </section>
    </div>
  );
}

function TableFields({ el, onChange }: { el: ElOf<"table">; onChange: (c: Partial<ElOf<"table">>, key?: string) => void }) {
  const cols = Math.max(...el.rows.map((r) => r.length));
  const set = (r: number, c: number, v: string) =>
    onChange({ rows: el.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) }, `cell${r}-${c}`);
  return (
    <section className={styles.block}>
      <h3>表</h3>
      <div className={styles.tableEdit} style={{ gridTemplateColumns: `repeat(${cols}, minmax(5rem, 1fr))` }}>
        {el.rows.flatMap((row, r) => row.map((v, c) => (
          <input key={`${r}-${c}`} value={v} maxLength={500} aria-label={`${r + 1} 行 ${c + 1} 列`} onChange={(e) => set(r, c, e.target.value)} />
        )))}
      </div>
      <div className={styles.row}>
        <button type="button" className="btn quiet small" disabled={el.rows.length >= 30} onClick={() => onChange({ rows: [...el.rows, Array(cols).fill("")] })}>行を足す</button>
        <button type="button" className="btn quiet small" disabled={el.rows.length <= 1} onClick={() => onChange({ rows: el.rows.slice(0, -1) })}>行を減らす</button>
        <button type="button" className="btn quiet small" disabled={cols >= 12} onClick={() => onChange({ rows: el.rows.map((r) => [...r, ""]) })}>列を足す</button>
        <button type="button" className="btn quiet small" disabled={cols <= 1} onClick={() => onChange({ rows: el.rows.map((r) => r.slice(0, -1)) })}>列を減らす</button>
      </div>
      <NumberField label="文字の大きさ" value={el.fs} min={6} max={100} onChange={(fs) => onChange({ fs }, "fs")} />
    </section>
  );
}

function ChartFields({ el, onChange }: { el: ElOf<"chart">; onChange: (c: Partial<ElOf<"chart">>, key?: string) => void }) {
  const set = (i: number, change: Partial<(typeof el.rows)[number]>, key: string) =>
    onChange({ rows: el.rows.map((r, j) => (j === i ? { ...r, ...change } : r)) }, `${key}${i}`);
  return (
    <section className={styles.block}>
      <h3>グラフ</h3>
      <Choice label="形" value={el.kind} options={[["bar", "縦の棒"], ["hbar", "横の棒"], ["line", "折れ線"]]} onChange={(kind) => onChange({ kind })} />
      <div className={styles.chartRows}>
        {el.rows.map((r, i) => (
          <div key={i}>
            <input value={r.l} maxLength={60} aria-label={`${i + 1} 番目の名前`} onChange={(e) => set(i, { l: e.target.value }, "l")} />
            <input type="number" min={0} step="any" defaultValue={r.v} aria-label={`${i + 1} 番目の値`} onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v) && v >= 0) set(i, { v: Math.min(v, 1e12) }, "v"); }} />
            <button type="button" className="btn quiet small" aria-label={`${i + 1} 番目を消す`} disabled={el.rows.length <= 1} onClick={() => onChange({ rows: el.rows.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
      </div>
      <div className={styles.row}>
        <button type="button" className="btn quiet small" disabled={el.rows.length >= 24} onClick={() => onChange({ rows: [...el.rows, { l: "項目", v: 10 }] })}>項目を足す</button>
        <label className={styles.num}><span>単位</span><input value={el.unit} maxLength={10} onChange={(e) => onChange({ unit: e.target.value }, "unit")} /></label>
        <NumberField label="文字の大きさ" value={el.fs} min={6} max={100} onChange={(fs) => onChange({ fs }, "fs")} />
      </div>
    </section>
  );
}
