"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Brand } from "@/components/app/Shell";
import { DocThumb, ThemeThumb } from "@/components/deck/SlideView";
import { useTemplates } from "@/components/templates/useTemplates";
import { slideHeading, slideName } from "@/lib/canvas/frame";
import { ICONS, ICON_NAMES } from "@/lib/canvas/icons";
import { shrinkImage } from "@/lib/canvas/image";
import { buildSlide, LAYOUT_KEYS, LAYOUTS, refit, type LayoutKey } from "@/lib/canvas/layouts";
import { icon, shape, text } from "@/lib/canvas/parts";
import { SCENES } from "@/lib/canvas/scenes";
import { elementSchema, MAX_CANVAS_SLIDES, MAX_ELEMENTS, newId, type El, type SlideDoc, type Theme } from "@/lib/canvas/schema";
import type { CanvasDeck } from "@/lib/canvas/store";
import { ApiError, loadDeck } from "./deck-api";
import { SlidePlayer } from "@/components/motion/MotionPlayer";
import { MotionPanel } from "./MotionPanel";
import { PartPanel } from "./PartPanel";
import { SamplesToggle } from "./SamplesToggle";
import { Stage } from "./Stage";
import type { SaveState } from "./saver";
import { editSlide, useEditor } from "./useEditor";
import styles from "./editor.module.css";

const CLIPBOARD = "application/x-minori-elements";
const TABS = [["part", "部品"], ["motion", "動き"], ["theme", "型"]] as const;

/** 資料の全部を取ってから、編集を始める */
export function EditorLoader({ deckId }: { deckId: string }) {
  const [deck, setDeck] = useState<CanvasDeck | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadDeck(deckId, controller.signal).then(setDeck, (e) => {
      if (!controller.signal.aborted) setError((e instanceof ApiError && e.message) || "資料を開けませんでした。もう一度お試しください。");
    });
    return () => controller.abort();
  }, [deckId]);
  if (error) {
    return (
      <main className={styles.loading}>
        <p className="notice error" role="alert">{error}</p>
        <button type="button" className="btn sub" onClick={() => window.location.reload()}>もう一度開く</button>
      </main>
    );
  }
  if (!deck) return <main className={styles.loading}><p>資料を開いています…</p></main>;
  return <EditorScreen deck={deck} />;
}

const duplicate = (els: El[], by = 24): El[] => {
  const groups = new Map<string, string>();
  return els.map((e) => {
    if (e.g && !groups.has(e.g)) groups.set(e.g, newId("g"));
    return { ...e, id: newId(), x: e.x + by, y: e.y + by, g: e.g && groups.get(e.g) };
  });
};

function EditorScreen({ deck }: { deck: CanvasDeck }) {
  const editor = useEditor(deck);
  const { slides, theme, title, commit, undo, redo, save, flush, saveAsCopy } = editor;
  // 見るページの #番号 から来たときは、同じページを開く（この部品は、ブラウザで読み込んでから出る）
  const [currentId, setCurrentId] = useState(() => {
    const n = Number(/^#(\d+)$/.exec(window.location.hash)?.[1]);
    return (deck.slides[n - 1] ?? deck.slides[0]).id;
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("part");
  // 型は大きいので、「型」を初めて開いたときに読み、あとは持っておく
  const [themesWanted, setThemesWanted] = useState(false);
  const themes = useTemplates(themesWanted);
  const [copying, setCopying] = useState(false);
  const [samplesMoving, setSamplesMoving] = useState(true);
  const [playing, setPlaying] = useState(0);
  const [dragging, setDragging] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const layoutDialog = useRef<HTMLDialogElement>(null);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const index = Math.max(0, slides.findIndex((s) => s.id === currentId));
  const doc = slides[index];
  const page = index + 1;

  const stop = useCallback(() => setPlaying(0), []);
  const play = useCallback(() => {
    setEditing(null);
    setPlaying((n) => n + 1);
  }, []);
  const open = useCallback((id: string) => {
    setCurrentId(id);
    setSelected([]);
    setEditing(null);
    setPlaying(0);
  }, []);
  const select = useCallback((ids: string[]) => setSelected(ids), []);

  const onSlide = useCallback(
    (change: (d: SlideDoc) => SlideDoc, key?: string) => commit(editSlide(doc.id, change), key && `${doc.id}:${key}`),
    [commit, doc.id],
  );

  const addEls = useCallback(
    (els: El[]) => {
      if (doc.els.length + els.length > MAX_ELEMENTS) {
        setMessage(`1 枚に置ける部品は ${MAX_ELEMENTS} 個までです。`);
        return;
      }
      onSlide((d) => ({ ...d, els: [...d.els, ...els] }));
      setSelected(els.map((e) => e.id));
      setTab("part");
      stop();
    },
    [doc.els.length, onSlide, stop],
  );

  const addImage = useCallback(
    async (file: Blob) => {
      try {
        const { src, w, h } = await shrinkImage(file);
        const f = Math.min(1, 640 / w, 440 / h);
        const box = { w: Math.round(w * f), h: Math.round(h * f) };
        addEls([{ id: newId(), t: "image", src, fit: "contain", x: Math.round((1280 - box.w) / 2), y: Math.round((720 - box.h) / 2), ...box }]);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "画像を足せませんでした");
      }
    },
    [addEls],
  );

  const addSlide = (key: LayoutKey) => {
    const s = buildSlide(key, theme);
    commit((x) => ({ ...x, slides: [...x.slides.slice(0, index + 1), s, ...x.slides.slice(index + 1)] }));
    open(s.id);
    layoutDialog.current?.close();
  };
  const copySlide = () => {
    const s: SlideDoc = { ...doc, id: newId("s") };
    commit((x) => ({ ...x, slides: [...x.slides.slice(0, index + 1), s, ...x.slides.slice(index + 1)] }));
    open(s.id);
  };
  const removeSlide = () => {
    if (slides.length <= 1) return;
    const next = slides[index + 1] ?? slides[index - 1];
    commit((x) => ({ ...x, slides: x.slides.filter((s) => s.id !== doc.id) }));
    open(next.id);
  };
  const moveSlide = (id: string, to: number) =>
    commit((x) => {
      const from = x.slides.findIndex((s) => s.id === id);
      if (from < 0 || to < 0 || to >= x.slides.length || from === to) return x;
      const list = [...x.slides];
      list.splice(to, 0, ...list.splice(from, 1));
      return { ...x, slides: list };
    });

  const removeSelected = useCallback(() => {
    if (!selected.length) return;
    onSlide((d) => ({ ...d, els: d.els.filter((e) => !selected.includes(e.id)) }));
    setSelected([]);
  }, [onSlide, selected]);

  // キー操作とコピー・貼り付け。入力欄にいるときは、ブラウザの動きのまま
  useEffect(() => {
    const typing = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!a && (a.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !["radio", "checkbox", "color"].includes((a as HTMLInputElement).type)));
    };
    const dialogOpen = () => !!document.querySelector("dialog[open]");
    const onKey = (e: KeyboardEvent) => {
      if (typing() || dialogOpen() || e.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        setSelected([]);
      } else if (mod && key === "y") {
        e.preventDefault();
        redo();
      } else if (mod && key === "a") {
        e.preventDefault();
        setSelected(doc.els.map((x) => x.id));
      } else if (mod && key === "d") {
        e.preventDefault();
        const copies = duplicate(doc.els.filter((x) => selected.includes(x.id)));
        if (copies.length) addEls(copies);
      } else if (mod) {
        return;
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape") {
        if (playing) stop();
        else setSelected([]);
      } else if (e.key === "Enter" && selected.length === 1 && document.activeElement === document.body) {
        const el = doc.els.find((x) => x.id === selected[0]);
        if (el && (el.t === "text" || el.t === "shape")) {
          e.preventDefault();
          setEditing(el.id);
        }
      } else if (e.key.startsWith("Arrow") && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        onSlide((d) => ({ ...d, els: d.els.map((x) => (selected.includes(x.id) ? { ...x, x: x.x + dx, y: x.y + dy } : x)) }), `nudge:${selected.join()}`);
      } else if (e.key === "PageDown" || e.key === "PageUp") {
        const next = slides[index + (e.key === "PageDown" ? 1 : -1)];
        if (next) {
          e.preventDefault();
          open(next.id);
        }
      }
    };
    const onCopy = (e: ClipboardEvent) => {
      if (typing() || dialogOpen() || !selected.length) return;
      e.preventDefault();
      e.clipboardData?.setData(CLIPBOARD, JSON.stringify(doc.els.filter((x) => selected.includes(x.id))));
      if (e.type === "cut") removeSelected();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing() || dialogOpen() || !e.clipboardData) return;
      const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
      const own = e.clipboardData.getData(CLIPBOARD);
      const plain = e.clipboardData.getData("text/plain").trim();
      if (own) {
        const parsed = elementSchema.array().safeParse(JSON.parse(own));
        if (parsed.success) addEls(duplicate(parsed.data));
      } else if (file) void addImage(file);
      else if (plain) addEls([text(plain.slice(0, 5000), { x: 240, y: 260, w: 800, h: 200 }, { fs: 26 })]);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [addEls, addImage, doc, index, onSlide, open, playing, redo, removeSelected, selected, slides, stop, undo]);

  const onRects = useCallback(
    (rects: Map<string, { x: number; y: number; w: number; h: number }>) =>
      onSlide((d) => ({ ...d, els: d.els.map((e) => ({ ...e, ...rects.get(e.id) })) })),
    [onSlide],
  );
  const onText = useCallback(
    (id: string, s: string) => onSlide((d) => ({ ...d, els: d.els.map((e) => (e.id === id && (e.t === "text" || e.t === "shape") ? { ...e, s } : e)) }), `text:${id}`),
    [onSlide],
  );

  /** 保存し終えてから、見る画面へ移る */
  const view = async (e: React.MouseEvent) => {
    e.preventDefault();
    setEditing(null);
    if (await flush()) window.location.assign(`/deck/${deck.id}#${page}`);
  };

  const center = (w: number, h: number) => ({ x: (1280 - w) / 2, y: (720 - h) / 2, w, h });

  return (
    <div className={styles.editor}>
      <header className={styles.header}>
        <Brand />
        <input className={styles.title} value={title} maxLength={200} aria-label="資料の名前" onChange={(e) => commit((s) => ({ ...s, title: e.target.value }), "title")} />
        <SaveBadge save={save} onRetry={() => void flush()} />
        <span className={styles.spacer} />
        <button type="button" className="btn quiet small" onClick={undo} disabled={!editor.canUndo} title="元に戻す（⌘Z）">元に戻す</button>
        <button type="button" className="btn quiet small" onClick={redo} disabled={!editor.canRedo} title="やり直す（⇧⌘Z）">やり直す</button>
        <button type="button" className="btn sub small" onClick={playing ? stop : play}>{playing ? "止める" : "動きを再生"}</button>
        <a className="btn small" href={`/deck/${deck.id}#${page}`} onClick={view}>見る・発表する</a>
      </header>

      {save.kind === "conflict" && (
        <div className={`notice warn ${styles.bar}`} role="alert">
          <span>この資料は、ほかの画面で直されました。上書きしないように、保存を止めています。</span>
          <button type="button" className="btn small" disabled={copying} onClick={async () => {
            setCopying(true);
            try {
              window.location.assign(`/deck/${await saveAsCopy()}/edit`);
            } catch (e) {
              setMessage(e instanceof Error ? e.message : "別の資料として残せませんでした");
              setCopying(false);
            }
          }}>この画面の直しを別の資料に残す</button>
          <button type="button" className="btn sub small" onClick={() => window.location.reload()}>新しいほうを開く</button>
        </div>
      )}
      {message && (
        <div className={`notice error ${styles.bar}`} role="alert">
          <span>{message}</span>
          <button type="button" className="btn quiet small" onClick={() => setMessage(null)}>閉じる</button>
        </div>
      )}

      <div className={styles.body}>
        <aside className={styles.slides} aria-label="スライドの一覧">
          <ol>
            {slides.map((s, i) => (
              <li
                key={s.id}
                draggable
                data-drag={dragging === s.id ? "" : undefined}
                onDragStart={(e) => {
                  setDragging(s.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(e) => dragging && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging) moveSlide(dragging, i);
                  setDragging(null);
                }}
              >
                <button type="button" className={styles.slideItem} aria-current={s.id === doc.id ? "page" : undefined} aria-label={`${i + 1}. ${slideName(slideHeading(s), i + 1)}`} onClick={() => open(s.id)}>
                  <span>{i + 1}</span>
                  <span className={styles.slideThumb}><DocThumb doc={s} theme={theme} page={i + 1} /></span>
                </button>
                {s.id === doc.id && (
                  <span className={styles.slideTools}>
                    <button type="button" onClick={() => moveSlide(s.id, i - 1)} disabled={i === 0} aria-label="前へ動かす">↑</button>
                    <button type="button" onClick={() => moveSlide(s.id, i + 1)} disabled={i === slides.length - 1} aria-label="後ろへ動かす">↓</button>
                    <button type="button" onClick={copySlide} disabled={slides.length >= MAX_CANVAS_SLIDES}>複製</button>
                    <button type="button" onClick={removeSlide} disabled={slides.length <= 1}>削除</button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn"
            disabled={slides.length >= MAX_CANVAS_SLIDES}
            onClick={() => {
              setLayoutOpen(true);
              layoutDialog.current?.showModal();
            }}
          >
            ＋ スライド
          </button>
        </aside>

        <main className={styles.center}>
          <div className={styles.tools} role="toolbar" aria-label="部品を足す">
            <button type="button" onClick={() => addEls([text("文字を入れる", center(520, 60), { fs: 32, b: true })])}>文字</button>
            <button type="button" onClick={() => addEls([shape("", center(320, 200), { sh: true })])}>四角</button>
            <button type="button" onClick={() => addEls([shape("", center(220, 220), { shape: "ellipse", fill: "soft" })])}>丸</button>
            <button type="button" onClick={() => addEls([shape("次へ", center(280, 84), { shape: "arrow", fill: "accent", c: "onAccent", b: true, r: 0 })])}>矢印</button>
            <button type="button" onClick={() => fileRef.current?.click()}>画像</button>
            <details className={styles.iconMenu}>
              <summary>アイコン</summary>
              <div>
                {ICON_NAMES.map((n) => (
                  <button key={n} type="button" aria-label={n} title={n} onClick={(e) => {
                    addEls([icon(n, center(96, 96))]);
                    e.currentTarget.closest("details")?.removeAttribute("open");
                  }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {ICONS[n].map((d) => <path key={d} d={d} />)}
                    </svg>
                  </button>
                ))}
              </div>
            </details>
            <button type="button" onClick={() => addEls([{ id: newId(), t: "table", ...center(800, 260), fs: 20, c: "ink", rows: [["項目", "A", "B"], ["", "", ""], ["", "", ""]] }])}>表</button>
            <button type="button" onClick={() => addEls([{ id: newId(), t: "chart", kind: "bar", ...center(760, 400), fs: 20, c: "accent", unit: "", rows: [{ l: "A", v: 20 }, { l: "B", v: 35 }, { l: "C", v: 50 }] }])}>グラフ</button>
            <button type="button" onClick={() => addEls([{ id: newId(), t: "ring", ...center(280, 280), p: 60, fs: 52, c: "accent" }])}>割合の輪</button>
            <input ref={fileRef} type="file" accept="image/*" hidden data-testid="image-file" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addImage(f);
              e.target.value = "";
            }} />
          </div>
          <Stage
            doc={doc}
            theme={theme}
            page={page}
            selected={selected}
            onSelect={select}
            onRects={onRects}
            editing={editing}
            onEdit={setEditing}
            onText={onText}
            playing={playing}
            onStop={stop}
          />
          <label className={styles.notes}>
            <span>台本</span>
            <textarea value={doc.notes} maxLength={20000} placeholder="話すことを書きます。発表者ツールに出て、共有のページには出ません。" onChange={(e) => onSlide((d) => ({ ...d, notes: e.target.value }), "notes")} />
          </label>
        </main>

        <aside className={styles.panel} aria-label="設定">
          <div className={`segmented ${styles.panelTabs}`} role="tablist">
            {TABS.map(([k, name]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => {
                setTab(k);
                if (k === "theme") setThemesWanted(true);
              }}>{name}</button>
            ))}
          </div>
          {tab === "part" && <PartPanel doc={doc} theme={theme} selected={selected} onSlide={onSlide} />}
          {tab === "motion" && (
            <MotionPanel
              doc={doc}
              theme={theme}
              samplesMoving={samplesMoving}
              onSamplesMoving={setSamplesMoving}
              selected={selected}
              onSelect={select}
              onSlide={onSlide}
              onAll={(change) => commit((s) => ({ ...s, slides: s.slides.map(change) }))}
              onPlay={play}
            />
          )}
          {tab === "theme" && (
            <ThemePanel choices={themes} onPick={(theme) => commit((s) => ({ ...s, theme, slides: s.slides.map((d) => refit(d, theme)) }))} />
          )}
        </aside>
      </div>

      <dialog ref={layoutDialog} className="sheet" aria-label="スライドを足す" onClose={() => setLayoutOpen(false)}>
        <div className={styles.dialogHead}>
          <h2>スライドを足す</h2>
          <button type="button" className="btn quiet small" onClick={() => layoutDialog.current?.close()}>閉じる</button>
        </div>
        {layoutOpen && <LayoutPicker theme={theme} samplesMoving={samplesMoving} onSamplesMoving={setSamplesMoving} onPick={addSlide} />}
      </dialog>
    </div>
  );
}

function ThemePanel({ choices: { templates, error }, onPick }: { choices: ReturnType<typeof useTemplates>; onPick: (theme: Theme) => void }) {
  return (
    <div className={styles.panelBody}>
      <p className={styles.tip}>押すと、この資料の色・書体・背景・見出しの場所が、まとめて替わります。</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!templates && <p className={styles.tip}>型を読み込んでいます…</p>}
      <div className={styles.themeList}>
        {templates?.map(({ id, name, theme, failed }) => (
          <button key={id} type="button" disabled={!theme} onClick={() => theme && onPick(theme)}>
            <span>{theme && <ThemeThumb theme={theme} />}</span>
            {failed ? `${name}（読み込めませんでした）` : name}
          </button>
        ))}
      </div>
      <a className="btn sub small" href="/templates">会社の型を作る</a>
    </div>
  );
}

function LayoutThumb({ theme, layout, playing }: { theme: Theme; layout: LayoutKey; playing: boolean }) {
  const doc = useMemo(() => buildSlide(layout, theme), [layout, theme]);
  return <SlidePlayer doc={doc} theme={theme} page={3} playing={playing} />;
}

function LayoutPicker({ theme, samplesMoving, onSamplesMoving, onPick }: {
  theme: Theme;
  samplesMoving: boolean;
  onSamplesMoving: (on: boolean) => void;
  onPick: (key: LayoutKey) => void;
}) {
  const groups = useMemo(() => [...new Set(LAYOUT_KEYS.map((k) => LAYOUTS[k].group))], []);
  const [pointed, setPointed] = useState<LayoutKey | null>(null);
  const [focused, setFocused] = useState<LayoutKey | null>(null);
  const shelves = groups.map((g) => (
    <section key={g} className={styles.layouts}>
      <h3>{g}</h3>
      <div>
        {LAYOUT_KEYS.filter((k) => LAYOUTS[k].group === g).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onPick(k)}
            onPointerEnter={() => setPointed(k)}
            onPointerLeave={() => setPointed(null)}
            onFocus={() => setFocused(k)}
            onBlur={() => setFocused(null)}
          >
            <span><LayoutThumb theme={theme} layout={k} playing={(samplesMoving && k in SCENES) || k === pointed || k === focused} /></span>
            {LAYOUTS[k].name}
            <small>{LAYOUTS[k].use}</small>
          </button>
        ))}
      </div>
    </section>
  ));
  return (
    <>
      <SamplesToggle moving={samplesMoving} onMoving={onSamplesMoving} />
      {shelves}
    </>
  );
}

function SaveBadge({ save, onRetry }: { save: SaveState; onRetry: () => void }) {
  const label = { saved: "保存しました", dirty: "保存していない直しがあります", saving: "保存しています…", failed: "", conflict: "保存を止めています" }[save.kind];
  return (
    <span className={styles.save} data-kind={save.kind} role="status" data-testid="save-state">
      {save.kind === "failed" ? (
        <>
          保存できていません：{save.message}
          <button type="button" className="btn quiet small" onClick={onRetry}>もう一度</button>
        </>
      ) : (
        label
      )}
    </span>
  );
}
