"use client";

import { autoAnimate, changeSpeed, clearAnimations, clipsOf, moveClip, type AutoStyle } from "@/lib/canvas/auto";
import { MOTION_GROUPS, MOTION_KEYS, MOTIONS, motionFits, type MotionGroup, type MotionKey } from "@/lib/canvas/motion";
import type { Anim, El, SlideDoc } from "@/lib/canvas/schema";
import { NumberField } from "./fields";
import { editEls } from "./useEditor";
import styles from "./editor.module.css";

type Props = {
  doc: SlideDoc;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onSlide: (change: (d: SlideDoc) => SlideDoc, key?: string) => void;
  onAll: (change: (d: SlideDoc) => SlideDoc) => void;
  onPlay: () => void;
};

const LENGTH: Partial<Record<MotionKey, number>> = { count: 1.4, slot: 1.6, draw: 1.4, mark: 0.8, spot: 2, hold: 2, move: 1.2, ripple: 0.8, chars: 0.8, bounce: 1 };

function lengthFor(kind: MotionKey, el: El): number {
  if (kind === "type" && "s" in el) return Math.min(Math.max(el.s.length * 0.06, 0.5), 6);
  return LENGTH[kind] ?? 0.7;
}

/** 選んだ部品に動きを付ける。いまの時刻があればそのまま、なければ最後の動きの少しあとに足す */
function applyKind(doc: SlideDoc, ids: string[], kind: MotionKey): SlideDoc {
  const others = doc.els.flatMap((e) => (e.an && !ids.includes(e.id) ? [e.an.d] : []));
  const at = others.length ? Math.min(Math.max(...others) + 0.4, 30) : 0.2;
  let order = 0;
  return editEls(ids, (e) => {
    if (!motionFits(kind, e)) return e;
    // スポットライトは、順番に当てる
    const d = kind === "spot" ? Math.min(at + 2 * order++, 30) : (e.an?.d ?? at);
    return { ...e, an: { k: kind, d, t: lengthFor(kind, e) } };
  })(doc);
}

export function MotionPanel({ doc, selected, onSelect, onSlide, onAll, onPlay }: Props) {
  const clips = clipsOf(doc);
  const els = doc.els.filter((e) => selected.includes(e.id));
  const current = els.find((e) => e.an)?.an;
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

      {els.length > 0 ? (
        <section className={styles.block}>
          <h3>選んだ部品の動き</h3>
          {current && (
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
          )}
          {(Object.keys(MOTION_GROUPS) as MotionGroup[]).map((g) => {
            const kinds = MOTION_KEYS.filter((k) => MOTIONS[k].group === g && els.some((e) => motionFits(k, e)));
            if (!kinds.length) return null;
            return (
              <div key={g}>
                <span className={styles.fieldLabel}>{MOTION_GROUPS[g]}</span>
                <div className={styles.kinds}>
                  {kinds.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={styles.kind}
                      aria-pressed={current?.k === k}
                      title={MOTIONS[k].hint}
                      onClick={() => {
                        onSlide((d) => applyKind(d, selected, k));
                        onPlay();
                      }}
                    >
                      {MOTIONS[k].name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <p className={styles.tip}>部品を選ぶと、28 種類の動きから選べます。</p>
      )}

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
