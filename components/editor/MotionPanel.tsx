"use client";

import { useState } from "react";
import { MotionSample } from "@/components/motion/MotionSample";
import { useReducedMotion } from "@/components/motion/useReducedMotion";
import { autoAnimate, changeSpeed, clearAnimations, clipsOf, moveClip, type AutoStyle } from "@/lib/canvas/auto";
import { defaultLength, MOTION_GROUP_KEYS, MOTION_GROUPS, MOTION_KEYS, MOTIONS, motionFits, suitedMotions, type MotionGroup, type MotionKey } from "@/lib/canvas/motion";
import type { Anim, El, SlideDoc, Theme } from "@/lib/canvas/schema";
import { NumberField } from "./fields";
import { editEls } from "./useEditor";
import styles from "./editor.module.css";

type Props = {
  doc: SlideDoc;
  theme: Theme;
  samplesMoving: boolean;
  onSamplesMoving: (on: boolean) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onSlide: (change: (d: SlideDoc) => SlideDoc, key?: string) => void;
  onAll: (change: (d: SlideDoc) => SlideDoc) => void;
  onPlay: () => void;
};

/** 選んだ部品に動きを付ける。いまの時刻があればそのまま、なければ最後の動きの少しあとに足す */
function applyKind(doc: SlideDoc, ids: string[], kind: MotionKey): SlideDoc {
  const others = doc.els.flatMap((e) => (e.an && !ids.includes(e.id) ? [e.an.d] : []));
  const at = others.length ? Math.min(Math.max(...others) + 0.4, 30) : 0.2;
  let order = 0;
  return editEls(ids, (e) => {
    if (!motionFits(kind, e)) return e;
    // スポットライトは、順番に当てる
    const d = kind === "spot" ? Math.min(at + 2 * order++, 30) : (e.an?.d ?? at);
    return { ...e, an: { k: kind, d, t: defaultLength(kind, e) } };
  })(doc);
}

type Shelf = "suited" | MotionGroup;
const SHELVES: [Shelf, string][] = [["suited", "おすすめ"], ...MOTION_GROUP_KEYS.map((g): [Shelf, string] => [g, MOTION_GROUPS[g]])];

function kindsOn(shelf: Shelf, els: El[]): MotionKey[] {
  if (shelf === "suited") return suitedMotions(els);
  return MOTION_KEYS.filter((k) => MOTIONS[k].group === shelf && (!els.length || els.some((e) => motionFits(k, e))));
}

type PickerProps = Pick<Props, "theme" | "samplesMoving" | "onSamplesMoving"> & {
  els: El[];
  current: MotionKey | undefined;
  onPick: (k: MotionKey) => void;
};

function KindPicker({ els, theme, samplesMoving, onSamplesMoving, current, onPick }: PickerProps) {
  const [wanted, setWanted] = useState<Shelf>("suited");
  const reduced = useReducedMotion();
  const shelves = SHELVES.filter(([key]) => kindsOn(key, els).length);
  const shelf = shelves.some(([key]) => key === wanted) ? wanted : shelves[0][0];
  return (
    <>
      {!els.length && <p className={styles.tip}>スライドの部品を選んでから押すと、その動きが付きます。</p>}
      <div className={styles.shelves} role="group" aria-label="動きの種類">
        {shelves.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={key === shelf} onClick={() => setWanted(key)}>{name}</button>
        ))}
      </div>
      <div className={styles.kinds} data-testid="motion-kinds">
        {kindsOn(shelf, els).map((k) => (
          <button key={k} type="button" className={styles.kind} disabled={!els.length} aria-pressed={current === k} onClick={() => onPick(k)}>
            <span className={styles.kindSample}><MotionSample kind={k} theme={theme} playing={samplesMoving} /></span>
            <span className={styles.kindName}>{MOTIONS[k].name}</span>
            <span className={styles.kindHint}>{MOTIONS[k].hint}</span>
          </button>
        ))}
      </div>
      {reduced ? (
        <p className={styles.tip}>お使いの端末が「動きを減らす」設定なので、例は止めてあります。</p>
      ) : (
        <label className={styles.toggle}>
          <input type="checkbox" checked={samplesMoving} onChange={(e) => onSamplesMoving(e.target.checked)} />
          例を動かす
        </label>
      )}
    </>
  );
}

export function MotionPanel({ doc, theme, samplesMoving, onSamplesMoving, selected, onSelect, onSlide, onAll, onPlay }: Props) {
  const clips = clipsOf(doc);
  const els = doc.els.filter((e) => selected.includes(e.id));
  const current = els.find((e) => e.an)?.an;
  const kinds = new Set(els.map((e) => e.an?.k));
  const shared = kinds.size === 1 ? current?.k : undefined;
  const total = Math.max(1, ...clips.map((c) => c.an.d + c.an.t));
  const patch = (ids: string[], change: Partial<Anim>, key: string) =>
    onSlide(editEls(ids, (e) => (e.an ? { ...e, an: { ...e.an, ...change } } : e)), `${key}:${ids.join()}`);
  const auto = (style: AutoStyle) => {
    onSlide((d) => autoAnimate(d, style));
    onPlay();
  };

  return (
    <div className={styles.panelBody}>
      <section className={styles.block}>
        <h3>おまかせ</h3>
        <div className={styles.row}>
          <button type="button" className="btn small" onClick={() => auto("flow")}>流れるように</button>
          <button type="button" className="btn sub small" onClick={() => auto("together")}>まとめて</button>
          <button type="button" className="btn quiet small" onClick={() => onSlide(clearAnimations)}>全部外す</button>
        </div>
        <div className={styles.row}>
          <button type="button" className="btn quiet small" onClick={() => onSlide((d) => changeSpeed(d, 1.25))}>もっとゆっくり</button>
          <button type="button" className="btn quiet small" onClick={() => onSlide((d) => changeSpeed(d, 0.8))}>もっと速く</button>
          <button type="button" className="btn quiet small" onClick={() => onAll((d) => autoAnimate(d, "flow"))}>全部の枚におまかせ</button>
        </div>
      </section>

      <section className={styles.block}>
        <h3>{els.length ? "選んだ部品の動き" : "動きの例"}</h3>
        {current && (
          <>
            <p className={styles.tip}>{shared ? `いまは「${MOTIONS[shared].name}」です。${MOTIONS[shared].hint}。` : "部品ごとに、ちがう動きが付いています。"}</p>
            <div className={styles.row}>
              <NumberField label="待ち（秒）" value={current.d} min={0} max={30} step={0.1} onChange={(d) => patch(els.map((e) => e.id), { d }, "d")} />
              <NumberField label="長さ（秒）" value={current.t} min={0.1} max={15} step={0.1} onChange={(t) => patch(els.map((e) => e.id), { t }, "t")} />
              {current.k === "move" && (
                <>
                  <NumberField label="出発 横" value={current.fx ?? -200} min={-1500} max={1500} step={10} onChange={(fx) => patch(els.map((e) => e.id), { fx }, "fx")} />
                  <NumberField label="出発 縦" value={current.fy ?? 160} min={-1500} max={1500} step={10} onChange={(fy) => patch(els.map((e) => e.id), { fy }, "fy")} />
                </>
              )}
              <button type="button" className="btn quiet small" onClick={() => onSlide(editEls(els.map((e) => e.id), (e) => ({ ...e, an: undefined })))}>動きを外す</button>
            </div>
          </>
        )}
        <KindPicker
          els={els}
          theme={theme}
          samplesMoving={samplesMoving}
          onSamplesMoving={onSamplesMoving}
          current={shared}
          onPick={(k) => {
            onSlide((d) => applyKind(d, selected, k));
            onPlay();
          }}
        />
      </section>

      <section className={styles.block}>
        <h3>出る順番</h3>
        {clips.length === 0 && <p className={styles.tip}>まだ動きはありません。</p>}
        <ol className={styles.clips}>
          {clips.map((c, i) => (
            <li key={c.key} data-on={c.ids.some((id) => selected.includes(id)) ? "" : undefined}>
              <button type="button" className={styles.clip} onClick={() => onSelect(c.ids)}>
                <span className={styles.clipName}>{c.label}</span>
                <span className={styles.clipKind}>{MOTIONS[c.an.k].name}・{c.an.d} 秒から</span>
                <span className={styles.clipBar}>
                  <i style={{ left: `${(c.an.d / total) * 100}%`, width: `${(c.an.t / total) * 100}%` }} />
                </span>
              </button>
              <span className={styles.clipMove}>
                <button type="button" aria-label={`${c.label} を前へ`} disabled={i === 0} onClick={() => onSlide((d) => moveClip(d, i, i - 1))}>↑</button>
                <button type="button" aria-label={`${c.label} を後ろへ`} disabled={i === clips.length - 1} onClick={() => onSlide((d) => moveClip(d, i, i + 1))}>↓</button>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
