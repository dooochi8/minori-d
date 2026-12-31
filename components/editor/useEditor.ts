"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withinLimits, type El, type SlideDoc } from "@/lib/canvas/schema";
import type { CanvasDeck } from "@/lib/canvas/store";
import { Saver, type SaveState, type Snapshot } from "./saver";

type State = { now: Snapshot; past: Snapshot[]; future: Snapshot[] };

const HISTORY = 100;
const SAVE_DELAY = 800;

/** 資料の状態・元に戻す・自動保存 */
export function useEditor(deck: CanvasDeck) {
  const [initial] = useState<Snapshot>(() => ({ title: deck.title, theme: deck.theme, slides: deck.slides }));
  const [state, setState] = useState<State>({ now: initial, past: [], future: [] });
  /** saved は、サーバーにあるはずの中身。画面の中身と違う間は「保存していない」と出す */
  const [status, setStatus] = useState<{ save: SaveState; saved: Snapshot }>({ save: { kind: "saved" }, saved: initial });
  const [saver] = useState(() => new Saver(deck.id, initial, deck.rev, (save, saved) => setStatus({ save, saved })));
  const latest = useRef(initial);
  const merge = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    latest.current = state.now;
  }, [state.now]);

  /** 直しを 1 つ積む。同じ key の直しが続くとき（文字を打つ、つまみを動かす）は、1 回の「元に戻す」にまとめる */
  const commit = useCallback((change: (s: Snapshot) => Snapshot, key?: string) => {
    const at = Date.now();
    const joined = !!key && merge.current?.key === key && at - merge.current.at < 1000;
    merge.current = key ? { key, at } : null;
    setState((s) => {
      const now = change(s.now);
      if (now === s.now) return s;
      return { now, past: joined ? s.past : [...s.past, s.now].slice(-HISTORY), future: [] };
    });
  }, []);

  const undo = useCallback(() => {
    merge.current = null;
    setState((s) => {
      const previous = s.past.at(-1);
      return previous ? { now: previous, past: s.past.slice(0, -1), future: [s.now, ...s.future] } : s;
    });
  }, []);
  const redo = useCallback(() => {
    merge.current = null;
    setState((s) => (s.future.length ? { now: s.future[0], past: [...s.past, s.now], future: s.future.slice(1) } : s));
  }, []);

  const flush = useCallback(() => saver.flush(() => latest.current), [saver]);

  // 中身が変わったときと、保存が進んだとき（保存の間に元に戻した分が残っているかもしれない）に、保存を予約する。
  // 失敗して何も進まなかったときは予約しないので、同じ失敗を繰り返さない
  useEffect(() => {
    if (saver.stopped) return;
    const id = window.setTimeout(() => void flush(), SAVE_DELAY);
    return () => window.clearTimeout(id);
  }, [state.now, status.saved, flush, saver]);

  // 保存できていない直しがあるまま閉じようとしたら、ブラウザの確認を出す
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (saver.needsSave(latest.current)) e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [saver]);

  /** 食い違ったとき：この画面の中身を、別の資料として残す */
  const saveAsCopy = useCallback(() => saver.saveAsCopy(latest.current), [saver]);

  return {
    ...state.now,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit,
    undo,
    redo,
    save: status.save.kind === "saved" && state.now !== status.saved ? ({ kind: "dirty" } as const) : status.save,
    flush,
    saveAsCopy,
  };
}

export type Editor = ReturnType<typeof useEditor>;

/** 1 枚だけを直す。場所や文字の長さは、保存できる範囲に収める */
export const editSlide = (id: string, change: (doc: SlideDoc) => SlideDoc) => (s: Snapshot): Snapshot => ({
  ...s,
  slides: s.slides.map((d) => (d.id === id ? withinLimits(change(d)) : d)),
});
/** 選んだ部品だけを直す */
export const editEls = (ids: string[], change: (el: El) => El) => (doc: SlideDoc): SlideDoc => ({
  ...doc,
  els: doc.els.map((e) => (ids.includes(e.id) ? change(e) : e)),
});
