"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SLIDE_WIDTH } from "@/lib/deck/types";
import { SlideFrame } from "./SlideFrame";
import { useSlideStore } from "./useSlideStore";
import {
  formatElapsed,
  isPlainKey,
  pageFromHash,
  useAnimationsSetting,
  useElapsed,
  useFitScale,
  usePresentChannel,
  useSessionStorageValue,
} from "./hooks";
import styles from "./deck.module.css";

type Props = {
  deckId: string;
  title: string;
  /** 目次（番号と名前）。本文はページごとに取ってくる */
  outline: { index: number; title: string }[];
  /** 一覧へ戻るリンク */
  backHref?: string;
  /** 編集画面へのリンク（画面で作った資料だけ） */
  editHref?: string;
  /** ヘッダーの右端に置くアカウントのメニュー */
  account?: React.ReactNode;
  /** ヘッダーに置く共有のボタン（持ち主の画面だけ） */
  share?: React.ReactNode;
  /** 本文を取る先（既定は持ち主用の API） */
  slideEndpoint?: string;
  /** 共有のページ：台本・発表者ツールを出さない */
  shared?: boolean;
};

const THUMB_WIDTH = 208;
const NEXT_WIDTH = 360;
const SESSION_KEY = "minori:present-session";

function newSessionId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function DeckViewer({ deckId, title, outline, backHref, editHref, account, share, slideEndpoint, shared = false }: Props) {
  const total = outline.length;
  const { store, ensure } = useSlideStore(deckId, { endpoint: slideEndpoint, notes: !shared });
  const [page, setPage] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [tab, setTab] = useState<"toc" | "thumbs">("toc");
  const [presenter, setPresenter] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [createdSession, setCreatedSession] = useState<string | null>(null);
  // 再読み込みしても同じ発表を続けられるよう、発表 ID はタブごとに覚える
  const storedSession = useSessionStorageValue(`${SESSION_KEY}:${deckId}`);
  const sessionId = createdSession ?? storedSession;
  const [animate, toggleAnimate] = useAnimationsSetting();
  const [elapsed, resetElapsed] = useElapsed(presenter);

  const fullscreenRef = useRef<HTMLDivElement>(null);
  const projectorRef = useRef<Window | null>(null);
  const pageRef = useRef(page);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  const [stageRef, scale] = useFitScale();

  // 投影用の画面から「いまのページは？」と聞かれたら答え、送られたらそろえる
  const post = usePresentChannel(deckId, sessionId, (msg, reply) => {
    if (msg.type === "hello") reply({ type: "page", page: pageRef.current });
    if (msg.type === "page") {
      const next = Math.min(Math.max(msg.page, 1), total);
      setPage(next);
      if (window.location.hash !== `#${next}`) history.replaceState(null, "", `#${next}`);
    }
  });

  const goTo = useCallback(
    (n: number) => {
      const next = Math.min(Math.max(n, 1), total);
      setPage(next);
      if (window.location.hash !== `#${next}`) history.replaceState(null, "", `#${next}`);
      post({ type: "page", page: next });
    },
    [total, post],
  );

  // 開いた直後と、URL の #番号 が手で変えられたとき
  useEffect(() => {
    const sync = () => setPage(pageFromHash(window.location.hash, total));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [total]);

  useEffect(() => {
    const onChange = () =>
      setFullscreen(document.fullscreenElement === fullscreenRef.current && !!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void fullscreenRef.current?.requestFullscreen().catch(() => {});
    }
  }, []);

  /** 投影用の別ウィンドウを開く。利用者の操作（キーかボタン）の中から呼ぶ */
  const openPresenter = useCallback(() => {
    let id = sessionId;
    if (!id) {
      id = newSessionId();
      window.sessionStorage.setItem(`${SESSION_KEY}:${deckId}`, id);
      setCreatedSession(id);
    }
    if (!presenter) resetElapsed();
    setPresenter(true);
    const url = `/present?deck=${encodeURIComponent(deckId)}&session=${encodeURIComponent(id)}#${pageRef.current}`;
    const win = window.open(url, `minori-projector-${id}`, "popup,width=1280,height=760");
    if (!win) {
      setPopupBlocked(true);
      return;
    }
    projectorRef.current = win;
    setPopupBlocked(false);
  }, [deckId, sessionId, presenter, resetElapsed]);

  const closePresenter = useCallback(() => {
    setPresenter(false);
    setPopupBlocked(false);
  }, []);

  // キー操作。本文の iframe にはフォーカスが入らないので、どこをクリックしたあとでも効く
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainKey(e)) return;
      switch (e.key) {
        case "ArrowRight":
          e.preventDefault();
          goTo(page + 1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          goTo(page - 1);
          break;
        case "n":
        case "N":
          if (shared) break;
          e.preventDefault();
          setNotesOpen((v) => !v);
          break;
        case "f":
        case "F":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "a":
        case "A":
          e.preventDefault();
          toggleAnimate();
          break;
        case "p":
        case "P":
          if (shared) break;
          e.preventDefault();
          openPresenter();
          break;
        case "Escape":
          if (presenter && !document.fullscreenElement) closePresenter();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, page, toggleFullscreen, toggleAnimate, openPresenter, closePresenter, presenter, shared]);

  // いまのページと次のページの本文を取ってくる。サムネイルを開いたら全部（1 枚ずつ）
  useEffect(() => {
    ensure(page);
    if (page < total) ensure(page + 1);
  }, [page, total, ensure]);
  useEffect(() => {
    if (tab === "thumbs") outline.forEach((s) => ensure(s.index));
  }, [tab, outline, ensure]);

  const currentMeta = outline[page - 1];
  const current = currentMeta ? { ...currentMeta, ...store[page] } : undefined;
  const nextMeta = outline[page];
  const next = nextMeta ? { ...nextMeta, ...store[page + 1] } : undefined;
  const thumbScale = THUMB_WIDTH / SLIDE_WIDTH;

  const stage = (
    <div
      ref={fullscreenRef}
      className={`${styles.stageWrap} ${fullscreen ? styles.stageFullscreen : ""}`}
      data-testid="stage-wrap"
    >
      <div className={styles.stage} ref={stageRef}>
        {current?.html !== undefined && scale > 0 && (
          <SlideFrame
            key={`${current.index}-${animate ? "a" : "s"}`}
            html={current.html}
            scale={scale}
            title={current.title}
            animate={animate}
          />
        )}
      </div>
    </div>
  );

  const controls = (
    <div className={styles.controls}>
      <div className={styles.controlsLeft}>
        <button type="button" className={styles.toolButton} onClick={toggleFullscreen} title="全画面 (F)">
          全画面 (F)
        </button>
        {!shared && (
          <button
            type="button"
            className={styles.toolButton}
            aria-pressed={presenter}
            onClick={openPresenter}
            title="発表者ツールと投影用の画面 (P)"
          >
            発表者ツール (P)
          </button>
        )}
        <button
          type="button"
          className={styles.toolButton}
          aria-pressed={animate}
          onClick={toggleAnimate}
          title="アニメーションの切り替え (A)"
        >
          動き {animate ? "オン" : "オフ"} (A)
        </button>
      </div>
      <div className={styles.controlsCenter}>
        <button
          type="button"
          className={styles.navButton}
          onClick={() => goTo(page - 1)}
          disabled={page <= 1}
          aria-label="前のスライド"
        >
          ←
        </button>
        <span className={styles.pageNum} aria-live="polite" data-testid="page-num">
          {page} / {total}
        </span>
        <button
          type="button"
          className={styles.navButton}
          onClick={() => goTo(page + 1)}
          disabled={page >= total}
          aria-label="次のスライド"
        >
          →
        </button>
      </div>
      <div className={styles.controlsRight}>
        {!presenter && !shared && (
          <button
            type="button"
            className={styles.notesButton}
            aria-pressed={notesOpen}
            onClick={() => setNotesOpen((v) => !v)}
          >
            台本 (N)
          </button>
        )}
      </div>
    </div>
  );

  const popupHelp = popupBlocked && (
    <div className={styles.popupHelp} role="alert">
      <strong>投影用の画面を開けませんでした。</strong>
      ブラウザがポップアップを止めています。アドレスバーの右端に出るポップアップのアイコンから「このサイトのポップアップを常に許可」を選び、もう一度
      P を押してください。
      <button type="button" className={styles.linkButton} onClick={() => setPopupBlocked(false)}>
        閉じる
      </button>
    </div>
  );

  if (presenter) {
    return (
      <div className={styles.viewer}>
        <header className={styles.header}>
          <span className={styles.brand}>minori space</span>
          <span className={styles.deckTitle}>発表者ツール · {title}</span>
          <span className={styles.headerSpacer} />
          <button type="button" className={styles.toolButton} onClick={openPresenter}>
            投影用の画面を開き直す
          </button>
          <button type="button" className={styles.toolButton} onClick={closePresenter}>
            発表者ツールを閉じる
          </button>
          {account}
        </header>
        {popupHelp}
        <div className={styles.presenterBody}>
          <main className={styles.main}>
            {stage}
            {controls}
          </main>
          <aside className={styles.presenterSide} aria-label="発表者ツール">
            <section className={styles.presenterBlock}>
              <h2 className={styles.presenterLabel}>経過時間</h2>
              <div className={styles.timerRow}>
                <span className={styles.timer} data-testid="elapsed">
                  {formatElapsed(elapsed)}
                </span>
                <button type="button" className={styles.toolButton} onClick={resetElapsed}>
                  0 に戻す
                </button>
              </div>
            </section>
            <section className={styles.presenterBlock}>
              <h2 className={styles.presenterLabel}>次のスライド</h2>
              {next ? (
                <SlideFrame
                  key={next.index}
                  html={next.html ?? ""}
                  scale={NEXT_WIDTH / SLIDE_WIDTH}
                  title={next.title}
                />
              ) : (
                <p className={styles.lastSlide} data-testid="last-slide">
                  最後のスライドです
                </p>
              )}
            </section>
            <section className={`${styles.presenterBlock} ${styles.presenterNotes}`}>
              <h2 className={styles.presenterLabel}>台本</h2>
              {current?.notes ? (
                <p className={styles.notesText} data-testid="presenter-notes">
                  {current.notes}
                </p>
              ) : (
                <p className={styles.notesEmpty} data-testid="presenter-notes">
                  台本はありません
                </p>
              )}
            </section>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.viewer}>
      <header className={styles.header}>
        {backHref ? (
          <a className={styles.brand} href={backHref}>
            minori space
          </a>
        ) : (
          <span className={styles.brand}>minori space</span>
        )}
        <span className={styles.deckTitle}>{title}</span>
        <span className={styles.headerSpacer} />
        {editHref && (
          <a className={`${styles.toolButton} ${styles.editLink}`} href={`${editHref}#${page}`}>
            編集
          </a>
        )}
        {share}
        {account}
      </header>
      {popupHelp}

      <div className={styles.body}>
        <nav className={styles.sidebar} aria-label="スライドの一覧">
          <div className={styles.tabs} role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "toc"}
              className={styles.tab}
              onClick={() => setTab("toc")}
            >
              目次
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "thumbs"}
              className={styles.tab}
              onClick={() => setTab("thumbs")}
            >
              サムネイル
            </button>
          </div>

          {tab === "toc" ? (
            <ol className={styles.toc}>
              {outline.map((s) => (
                <li key={s.index}>
                  <button
                    type="button"
                    className={styles.tocItem}
                    aria-current={s.index === page ? "page" : undefined}
                    onClick={() => goTo(s.index)}
                  >
                    <span className={styles.tocNum}>{s.index}</span>
                    <span className={styles.tocTitle}>{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <ol className={styles.thumbs}>
              {outline.map((s) => (
                <li key={s.index}>
                  <button
                    type="button"
                    className={styles.thumbItem}
                    aria-current={s.index === page ? "page" : undefined}
                    aria-label={`${s.index}. ${s.title}`}
                    onClick={() => goTo(s.index)}
                  >
                    <span className={styles.thumbNum}>{s.index}</span>
                    <SlideFrame html={store[s.index]?.html ?? ""} scale={thumbScale} title={s.title} loading="lazy" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </nav>

        <main className={styles.main}>
          {stage}
          {controls}

          {notesOpen && !shared && (
            <section className={styles.notes} aria-label="台本">
              {current?.notes ? (
                <p className={styles.notesText}>{current.notes}</p>
              ) : (
                <p className={styles.notesEmpty}>台本はありません</p>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
