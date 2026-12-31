"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";

/** `#3` のような番号を読む。範囲の外や数字でないときは 1 */
export function pageFromHash(hash: string, total: number): number {
  const m = /^#(\d+)$/.exec(hash);
  if (!m) return 1;
  const n = Number(m[1]);
  return n >= 1 && n <= total ? n : 1;
}

/** いまのページ。URL の #番号 とそろえる。返す関数は、範囲に収めて移り、移った先の番号を返す */
export function usePage(total: number): [number, (n: number) => number] {
  const [page, setPage] = useState(1);
  useEffect(() => {
    const sync = () => setPage(pageFromHash(window.location.hash, total));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [total]);
  const show = useCallback(
    (n: number) => {
      const next = Math.min(Math.max(n, 1), total);
      setPage(next);
      if (window.location.hash !== `#${next}`) history.replaceState(null, "", `#${next}`);
      return next;
    },
    [total],
  );
  return [page, show];
}

/**
 * 要素に収まる 1280×720 の倍率（縦横同じ比率）。
 * 返す ref を要素に付ける。要素が付け替わっても（画面の切り替えなど）測り直す。
 */
export function useFitScale(): [(el: HTMLElement | null) => void, number] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      const s = Math.min(width / SLIDE_WIDTH, height / SLIDE_HEIGHT);
      setScale(s > 0 ? s : 0);
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, scale];
}

// ---- アニメーションの切り替え（A）。localStorage に覚え、ほかのウィンドウにも伝わる ----

const ANIMATION_KEY = "minori:animations";
const animationListeners = new Set<() => void>();

function subscribeAnimations(listener: () => void) {
  animationListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ANIMATION_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    animationListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function readAnimations(): boolean {
  try {
    return window.localStorage.getItem(ANIMATION_KEY) !== "off";
  } catch {
    return true;
  }
}

export function useAnimationsSetting(): [boolean, () => void] {
  const enabled = useSyncExternalStore(subscribeAnimations, readAnimations, () => true);
  const toggle = useCallback(() => {
    try {
      window.localStorage.setItem(ANIMATION_KEY, readAnimations() ? "off" : "on");
    } catch {
      // 保存できない環境では、このページの間だけ切り替わらない
    }
    animationListeners.forEach((l) => l());
  }, []);
  return [enabled, toggle];
}

// ---- 手元と投影のページ同期 ----

export type PresentMessage = { type: "hello" } | { type: "page"; page: number };

/**
 * 同じ資料・同じ発表（session）のウィンドウ同士だけでページをそろえる。
 * チャンネル名に資料 ID と発表 ID を入れるので、別の資料や別の発表のタブは動かない。
 */
export function usePresentChannel(
  deckId: string,
  sessionId: string | null,
  onMessage: (msg: PresentMessage, reply: (msg: PresentMessage) => void) => void,
) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const handlerRef = useRef(onMessage);
  useEffect(() => {
    handlerRef.current = onMessage;
  });

  useEffect(() => {
    if (!sessionId || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(`minori-present:${deckId}:${sessionId}`);
    channel.onmessage = (e: MessageEvent<PresentMessage>) =>
      handlerRef.current(e.data, (m) => channel.postMessage(m));
    channelRef.current = channel;
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [deckId, sessionId]);

  return useCallback((msg: PresentMessage) => {
    channelRef.current?.postMessage(msg);
  }, []);
}

/** 経過時間（秒）。reset で 0 に戻す */
export function useElapsed(running: boolean): [number, () => void] {
  // 最初の描画（サーバーでの事前描画を含む）では時刻を読まない。開始は reset で決める
  const [start, setStart] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);
  const reset = useCallback(() => {
    const t = Date.now();
    setStart(t);
    setNow(t);
  }, []);
  return [Math.max(0, Math.floor((now - start) / 1000)), reset];
}

export function formatElapsed(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** キー操作を受けてよいか（入力欄や修飾キーのときは受けない） */
export function isPlainKey(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const target = e.target as HTMLElement | null;
  if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return false;
  return true;
}

const noopSubscribe = () => () => {};

/** sessionStorage の値。サーバーでは null */
export function useSessionStorageValue(key: string): string | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
}
