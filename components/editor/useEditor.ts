"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { El, SlideDoc, Theme } from "@/lib/canvas/schema";
import type { CanvasDeck } from "@/lib/canvas/store";

export type Snapshot = { title: string; theme: Theme; slides: SlideDoc[] };
export type SaveState =
  | { kind: "saved" }
  | { kind: "dirty" }
  | { kind: "saving" }
  /** 通信などの失敗。もう一度保存できる */
  | { kind: "failed"; message: string }
  /** ほかの画面で直された。上書きはしない */
  | { kind: "conflict" };

type State = { now: Snapshot; past: Snapshot[]; future: Snapshot[] };

const HISTORY = 100;
const SAVE_DELAY = 800;
const CHUNK_CHARS = 1_200_000;

class SaveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function put(id: string, body: unknown): Promise<number> {
  const res = await fetch(`/api/canvas/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SaveError(data.error ?? "保存できませんでした", res.status);
  return data.rev;
}

/** 変わったスライドを、1 回に送れる大きさに分ける */
function chunk(slides: SlideDoc[]): SlideDoc[][] {
  let current: SlideDoc[] = [];
  const chunks = [current];
  let size = 0;
  for (const s of slides) {
    const n = JSON.stringify(s).length;
    if (size + n > CHUNK_CHARS && current.length) {
      current = [];
      chunks.push(current);
      size = 0;
    }
    current.push(s);
    size += n;
  }
  return chunks;
}

/** 資料の状態・元に戻す・自動保存 */
export function useEditor(deck: CanvasDeck) {
  const initial: Snapshot = { title: deck.title, theme: deck.theme, slides: deck.slides };
  const [state, setState] = useState<State>({ now: initial, past: [], future: [] });
  const [save, setSave] = useState<SaveState>({ kind: "saved" });
  /** 保存し終えた中身。画面の中身と違う間は「保存していない」と出す */
  const [savedNow, setSavedNow] = useState(initial);
  const latest = useRef(initial);
  const saved = useRef(initial);
  const rev = useRef(deck.rev);
  const running = useRef<Promise<void> | null>(null);
  const stopped = useRef(false);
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

  const flush = useCallback(async (): Promise<boolean> => {
    while (running.current) await running.current;
    if (stopped.current) return false;
    const target = latest.current;
    const base = saved.current;
    if (target === base) return true;
    const before = new Map(base.slides.map((s) => [s.id, s]));
    const changed = target.slides.filter((s) => before.get(s.id) !== s);
    const work = (async () => {
      setSave({ kind: "saving" });
      try {
        // 型は画像を含んで大きいことがあるので、スライドとは別に送る
        if (target.theme !== base.theme) rev.current = await put(deck.id, { rev: rev.current, theme: target.theme, slides: [] });
        const chunks = chunk(changed);
        for (const [i, slides] of chunks.entries()) {
          const last = i === chunks.length - 1;
          rev.current = await put(deck.id, {
            rev: rev.current,
            slides,
            ...(last ? { order: target.slides.map((s) => s.id), title: target.title.trim() || "無題の資料" } : {}),
          });
        }
        saved.current = target;
        setSavedNow(target);
        setSave({ kind: "saved" });
      } catch (e) {
        if (e instanceof SaveError && e.status === 409) {
          stopped.current = true;
          setSave({ kind: "conflict" });
        } else {
          const known = e instanceof SaveError && e.status < 500;
          setSave({ kind: "failed", message: known ? e.message : "通信に失敗しました。" });
        }
      }
    })();
    running.current = work;
    await work;
    running.current = null;
    return saved.current === target;
  }, [deck.id]);

  useEffect(() => {
    if (state.now === saved.current || stopped.current) return;
    const id = window.setTimeout(() => void flush(), SAVE_DELAY);
    return () => window.clearTimeout(id);
  }, [state.now, flush]);

  // 保存できていない直しがあるまま閉じようとしたら、ブラウザの確認を出す
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  /** 食い違ったとき：この画面の中身を、別の資料として残す */
  const saveAsCopy = useCallback(async (): Promise<string> => {
    const res = await fetch("/api/canvas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: `${latest.current.title}（この画面の直し）`.slice(0, 200), templateId: "builtin-minori", layouts: ["blank"] }),
    });
    const { id } = await res.json();
    if (!res.ok) throw new Error("別の資料として残せませんでした");
    const target = latest.current;
    let r = await put(id, { rev: 0, theme: target.theme, slides: [] });
    const chunks = chunk(target.slides);
    for (const [i, slides] of chunks.entries()) {
      r = await put(id, { rev: r, slides, ...(i === chunks.length - 1 ? { order: target.slides.map((s) => s.id) } : {}) });
    }
    saved.current = target;
    return id;
  }, []);

  return {
    ...state.now,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit,
    undo,
    redo,
    save: save.kind === "saved" && state.now !== savedNow ? ({ kind: "dirty" } as const) : save,
    flush,
    saveAsCopy,
  };
}

export type Editor = ReturnType<typeof useEditor>;

/** 1 枚だけを直す */
export const editSlide = (id: string, change: (doc: SlideDoc) => SlideDoc) => (s: Snapshot): Snapshot => ({
  ...s,
  slides: s.slides.map((d) => (d.id === id ? change(d) : d)),
});
/** 選んだ部品だけを直す */
export const editEls = (ids: string[], change: (el: El) => El) => (doc: SlideDoc): SlideDoc => ({
  ...doc,
  els: doc.els.map((e) => (ids.includes(e.id) ? change(e) : e)),
});
