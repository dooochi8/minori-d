"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CANVAS_CSS } from "@/lib/canvas/css";
import { textLayout } from "@/lib/canvas/frame";
import { motionEnd } from "@/lib/canvas/motion";
import { fontStack, renderSlide } from "@/lib/canvas/render";
import { MAX_TEXT, type Color, type El, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "@/lib/deck/types";
import { useFitScale } from "@/components/deck/hooks";
import styles from "./editor.module.css";

type Rect = { x: number; y: number; w: number; h: number };
type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const SNAP = 6;
const MIN = 8;

type Props = {
  doc: SlideDoc;
  theme: Theme;
  page: number;
  selected: string[];
  onSelect: (ids: string[]) => void;
  /** 動かした・大きさを変えた結果 */
  onRects: (rects: Map<string, Rect>) => void;
  editing: string | null;
  onEdit: (id: string | null) => void;
  onText: (id: string, s: string) => void;
  /** 0 より大きいと再生中。数が変わるたびに最初から再生する */
  playing: number;
  onStop: () => void;
};

const rectOf = ({ x, y, w, h }: Rect): Rect => ({ x, y, w, h });
const bounds = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};
const themeColor = (theme: Theme, c: Color) => (c.startsWith("#") ? c : theme.colors[c as keyof Theme["colors"]]);

/** 近い線（スライドの端と中央・ほかの部品の端と中央）に吸い付くずれと、出す補助線 */
function snapTo(moving: number[], lines: number[], threshold: number): { by: number; line: number | null } {
  let best = { by: 0, line: null as number | null, d: threshold };
  for (const m of moving) {
    for (const l of lines) {
      const d = Math.abs(l - m);
      if (d < best.d) best = { by: l - m, line: l, d };
    }
  }
  return best;
}

export function Stage({ doc, theme, page, selected, onSelect, onRects, editing, onEdit, onText, playing, onStop }: Props) {
  const [fitRef, scale] = useFitScale();
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Map<string, Rect> | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const html = useMemo(() => renderSlide(doc, theme, page, { editing: true }), [doc, theme, page]);

  // 編集画面でも、発表と同じ関数・同じ CSS で描く。アプリの CSS と混ざらないように shadow DOM に入れる。
  // 要件（6 章）は HTML を iframe だけで描くとしているが、ここは取り込んだ HTML ではなく、形を確かめた JSON から
  // renderSlide がエスケープして組んだものだけなので、部品をじかに動かすために例外にする
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    if (!layerRef.current) {
      const style = document.createElement("style");
      style.textContent = CANVAS_CSS;
      const layer = document.createElement("div");
      root.replaceChildren(style, layer);
      layerRef.current = layer;
    }
    const layer = layerRef.current;
    layer.className = playing ? "dd-animate" : "cv-edit";
    layer.innerHTML = html;
  }, [html, playing]);

  // 動かしている間は、作り直さずに位置だけを当てる
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer || !live) return;
    for (const [id, r] of live) {
      const node = layer.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      if (node) Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
  }, [live, html]);

  // 直している文字は、下の表示を隠して入力欄だけを見せる
  useLayoutEffect(() => {
    if (!editing) return;
    const node = layerRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(editing)}"] .tx`);
    if (!node) return;
    for (const child of node.children) (child as HTMLElement).style.visibility = "hidden";
    return () => {
      for (const child of node.children) (child as HTMLElement).style.visibility = "";
    };
  }, [editing, html]);

  // 再生は、いちばん遅い動きが終わったら止める
  useEffect(() => {
    if (!playing) return;
    const end = Math.max(0, ...doc.els.map((e) => (e.an ? motionEnd(e.an) : 0)));
    const id = window.setTimeout(onStop, end * 1000 + 700);
    return () => window.clearTimeout(id);
  }, [playing, doc, onStop]);

  /** 文字が箱より長くなったら、箱の高さを伸ばす */
  const grow = useCallback(
    (id: string) => {
      const el = doc.els.find((e) => e.id === id);
      const node = layerRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .tx`);
      if (!el || !node) return;
      const need = [...node.children].reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0) + (el.t === "shape" ? 24 : 0);
      if (need > el.h + 1) onRects(new Map([[id, { ...rectOf(el), h: Math.ceil(need) }]]));
    },
    [doc, onRects],
  );
  const wasEditing = useRef<string | null>(null);
  useEffect(() => {
    if (wasEditing.current && wasEditing.current !== editing) grow(wasEditing.current);
    wasEditing.current = editing;
  }, [editing, grow]);

  const point = (e: { clientX: number; clientY: number }) => {
    const box = overlayRef.current!.getBoundingClientRect();
    return { x: (e.clientX - box.left) / scale, y: (e.clientY - box.top) / scale };
  };

  /** ポインターを離すまで追いかける。最後に確定した値だけを onEnd に渡す */
  const track = (start: React.PointerEvent, onMove: (dx: number, dy: number, e: PointerEvent) => void, onEnd: (moved: boolean) => void) => {
    const from = { x: start.clientX, y: start.clientY };
    let moved = false;
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 3) return;
      moved = true;
      onMove((e.clientX - from.x) / scale, (e.clientY - from.y) / scale, e);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      onEnd(moved);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const linesFor = (ids: string[]) => {
    const others = doc.els.filter((e) => !ids.includes(e.id));
    return {
      xs: [0, SLIDE_WIDTH / 2, SLIDE_WIDTH, ...others.flatMap((e) => [e.x, e.x + e.w / 2, e.x + e.w])],
      ys: [0, SLIDE_HEIGHT / 2, SLIDE_HEIGHT, ...others.flatMap((e) => [e.y, e.y + e.h / 2, e.y + e.h])],
    };
  };

  const startMove = (e: React.PointerEvent, el: El) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (editing) onEdit(null);
    const family = el.g ? doc.els.filter((x) => x.g === el.g).map((x) => x.id) : [el.id];
    let ids = selected;
    if (e.shiftKey) {
      ids = selected.includes(el.id) ? selected.filter((id) => !family.includes(id)) : [...new Set([...selected, ...family])];
      onSelect(ids);
    } else if (!selected.includes(el.id)) {
      ids = family;
      onSelect(ids);
    }
    const base = new Map(doc.els.filter((x) => ids.includes(x.id)).map((x) => [x.id, rectOf(x)]));
    if (!base.size) return;
    const box = bounds([...base.values()]);
    const lines = linesFor(ids);
    let result: Map<string, Rect> | null = null;
    track(
      e,
      (dx, dy, ev) => {
        let mx = dx;
        let my = dy;
        // Shift を押している間は、縦か横だけに動かす
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) my = 0;
          else mx = 0;
        }
        const sx = snapTo([box.x + mx, box.x + box.w / 2 + mx, box.x + box.w + mx], lines.xs, SNAP / scale);
        const sy = snapTo([box.y + my, box.y + box.h / 2 + my, box.y + box.h + my], lines.ys, SNAP / scale);
        setGuides({ x: sx.line, y: sy.line });
        result = new Map([...base].map(([id, r]) => [id, { ...r, x: Math.round(r.x + mx + sx.by), y: Math.round(r.y + my + sy.by) }]));
        setLive(result);
      },
      () => {
        if (result) onRects(result);
        setLive(null);
        setGuides({ x: null, y: null });
      },
    );
  };

  const startResize = (e: React.PointerEvent, handle: Handle) => {
    e.stopPropagation();
    const items = doc.els.filter((x) => selected.includes(x.id));
    const base = bounds(items);
    const lines = linesFor(selected);
    // 画像・輪・アイコンは、角を引いたときに縦横の比を保つ
    const keep = items.every((x) => x.t === "image" || x.t === "ring" || x.t === "icon") && handle.length === 2;
    let result: Map<string, Rect> | null = null;
    track(
      e,
      (dx, dy, ev) => {
        let { x, y, w, h } = base;
        if (handle.includes("e")) w += dx + snapTo([base.x + base.w + dx], lines.xs, SNAP / scale).by;
        if (handle.includes("s")) h += dy + snapTo([base.y + base.h + dy], lines.ys, SNAP / scale).by;
        if (handle.includes("w")) {
          const by = dx + snapTo([base.x + dx], lines.xs, SNAP / scale).by;
          x += Math.min(by, base.w - MIN);
          w -= Math.min(by, base.w - MIN);
        }
        if (handle.includes("n")) {
          const by = dy + snapTo([base.y + dy], lines.ys, SNAP / scale).by;
          y += Math.min(by, base.h - MIN);
          h -= Math.min(by, base.h - MIN);
        }
        w = Math.max(w, MIN);
        h = Math.max(h, MIN);
        if (keep !== ev.shiftKey && handle.length === 2) {
          const f = Math.max(w / base.w, h / base.h);
          if (handle.includes("w")) x = base.x + base.w - base.w * f;
          if (handle.includes("n")) y = base.y + base.h - base.h * f;
          w = base.w * f;
          h = base.h * f;
        }
        const fx = w / (base.w || 1);
        const fy = h / (base.h || 1);
        result = new Map(
          items.map((r) => [
            r.id,
            { x: Math.round(x + (r.x - base.x) * fx), y: Math.round(y + (r.y - base.y) * fy), w: Math.round(r.w * fx), h: Math.round(r.h * fy) },
          ]),
        );
        setLive(result);
      },
      () => {
        if (result) onRects(result);
        setLive(null);
      },
    );
  };

  const startMarquee = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (editing) onEdit(null);
    const from = point(e);
    let hit: string[] = e.shiftKey ? selected : [];
    onSelect(hit);
    track(
      e,
      (dx, dy) => {
        const r = { x: Math.min(from.x, from.x + dx), y: Math.min(from.y, from.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
        setMarquee(r);
        hit = doc.els.filter((x) => x.x < r.x + r.w && x.x + x.w > r.x && x.y < r.y + r.h && x.y + x.h > r.y).map((x) => x.id);
      },
      (moved) => {
        setMarquee(null);
        if (moved) onSelect(hit);
      },
    );
  };

  const px = (r: Rect): React.CSSProperties => ({ left: r.x * scale, top: r.y * scale, width: r.w * scale, height: r.h * scale });
  const current = (e: El): Rect => live?.get(e.id) ?? e;
  const chosen = doc.els.filter((e) => selected.includes(e.id));
  const frame = chosen.length ? bounds(chosen.map(current)) : null;
  const target = editing ? doc.els.find((e) => e.id === editing) : undefined;

  return (
    <div className={styles.stageFit} ref={fitRef}>
      <div className={styles.stageBox} style={{ width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale }} data-testid="editor-stage">
        <div ref={hostRef} className={styles.stageHost} style={{ transform: `scale(${scale})` }} />
        {playing ? (
          <button type="button" className={styles.playCover} onClick={onStop} aria-label="再生を止める" />
        ) : (
          <div data-testid="stage-overlay" ref={overlayRef} className={styles.overlay} onPointerDown={startMarquee}>
            {doc.els.map((e) => (
              <div
                key={e.id}
                className={`${styles.hit} ${selected.includes(e.id) ? styles.hitOn : ""}`}
                style={{ ...px(current(e)), transform: e.rot ? `rotate(${e.rot}deg)` : undefined }}
                data-el={e.id}
                onPointerDown={(ev) => startMove(ev, e)}
                onDoubleClick={() => {
                  onSelect([e.id]);
                  if (e.t === "text" || e.t === "shape") onEdit(e.id);
                }}
              />
            ))}
            {frame && !editing && (
              <div className={styles.frame} style={px(frame)}>
                {HANDLES.map((h) => (
                  <span key={h} className={`${styles.handle} ${styles[h]}`} onPointerDown={(e) => startResize(e, h)} data-handle={h} />
                ))}
              </div>
            )}
            {guides.x !== null && <span className={styles.guideX} style={{ left: guides.x * scale }} />}
            {guides.y !== null && <span className={styles.guideY} style={{ top: guides.y * scale }} />}
            {marquee && <span className={styles.marquee} style={px(marquee)} />}
            {target && (target.t === "text" || target.t === "shape") && (
              <TextEditor key={target.id} el={target} theme={theme} scale={scale} onText={onText} onDone={() => onEdit(null)} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type TextEl = Extract<El, { t: "text" | "shape" }>;

/** 部品の上に重ねる入力欄。文字の大きさ・太さ・そろえを、部品と同じにする */
function TextEditor({ el, theme, scale, onText, onDone }: { el: TextEl; theme: Theme; scale: number; onText: Props["onText"]; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "0px";
    t.style.height = `${t.scrollHeight}px`;
  };
  useLayoutEffect(fit, [el.s, el.w, scale]);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const { va, al, big } = textLayout(el);
  const isList = el.t === "text" && el.list;
  return (
    <div
      className={styles.textEditor}
      style={{
        left: el.x * scale,
        top: el.y * scale,
        width: el.w * scale,
        minHeight: el.h * scale,
        justifyContent: va === "top" ? "flex-start" : va === "middle" ? "center" : "flex-end",
        padding: el.t === "shape" ? `${12 * scale}px ${20 * scale}px` : 0,
        paddingRight: el.t === "shape" && el.shape === "arrow" ? 36 * scale : undefined,
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <textarea
        ref={ref}
        value={el.s}
        maxLength={MAX_TEXT}
        aria-label="文字を直す"
        rows={1}
        onChange={(e) => onText(el.id, e.target.value)}
        onBlur={onDone}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) onDone();
        }}
        style={{
          fontSize: el.fs * scale,
          lineHeight: big ? 1.3 : 1.5,
          fontWeight: el.b ? 700 : 400,
          fontFamily: fontStack(theme.fonts[el.font ?? "body"]),
          color: themeColor(theme, el.c),
          textAlign: al,
          paddingLeft: isList ? "1.15em" : 0,
        }}
      />
    </div>
  );
}
