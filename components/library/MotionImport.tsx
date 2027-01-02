"use client";

import { useRef, useState } from "react";
import { Saver, type Snapshot } from "@/components/editor/saver";
import { useTemplates } from "@/components/templates/useTemplates";
import type { Theme } from "@/lib/canvas/schema";
import type { Dropped, MotionDeck } from "@/lib/motion-deck/read";
import { ThemePicker } from "./ThemePicker";
import styles from "./library.module.css";

const TITLE_MAX = 200;

async function readFile(file: File): Promise<MotionDeck> {
  const [{ MAX_DECK_BYTES, MotionDeckError, readMotionDeck }, { embedPicture }] = await Promise.all([
    import("@/lib/motion-deck/read"),
    import("@/lib/motion-deck/picture"),
  ]);
  if (file.size > MAX_DECK_BYTES) throw new MotionDeckError("ファイルが大きすぎます（40 MiB まで）。");
  return readMotionDeck(await file.text(), embedPicture);
}

async function fitted(deck: MotionDeck, title: string, theme: Theme, matchColors: boolean): Promise<Snapshot> {
  const { fitToTheme } = await import("@/lib/motion-deck/fit");
  return { title, theme, slides: fitToTheme(deck.slides, theme, { matchColors }) };
}

function leftOut({ videos, pictures, others }: Dropped): string {
  const parts = [videos && `動画 ${videos} 個`, pictures && `読めない画像 ${pictures} 個`, others && `そのほかの部品 ${others} 個`].filter(Boolean);
  return parts.length ? `入れられないもの：${parts.join("、")}` : "";
}

export function MotionImport() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const { templates, error: templatesError } = useTemplates(open);
  const [picked, setPicked] = useState<string>();
  const chosen = templates?.find((t) => t.id === picked) ?? templates?.[0];
  const [matchColors, setMatchColors] = useState(true);
  const [title, setTitle] = useState("");
  const [deck, setDeck] = useState<MotionDeck | null>(null);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef<Saver | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    started.current = null;
    setDeck(null);
    setError(null);
    setBusy("reading");
    try {
      const read = await readFile(file);
      setDeck(read);
      setTitle((read.title || file.name.replace(/\.json$/i, "")).slice(0, TITLE_MAX));
    } catch (e) {
      setError(e instanceof Error && e.name === "MotionDeckError" ? e.message : "ファイルを読めませんでした。もう一度お試しください。");
    } finally {
      setBusy(null);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deck || !chosen?.theme) return;
    setBusy("saving");
    setError(null);
    try {
      const snapshot = await fitted(deck, title.trim() || "無題の資料", chosen.theme, matchColors);
      const saver = (started.current ??= await Saver.create(snapshot.title, snapshot.theme));
      if (await saver.flush(() => snapshot)) {
        window.location.assign(`/deck/${saver.id}/edit`);
        return;
      }
      if (saver.stopped) started.current = null;
      setError("途中までしか保存できませんでした。もう一度押すと、続きから保存します。");
    } catch {
      setError("作れませんでした。もう一度お試しください。");
    }
    setBusy(null);
  };

  return (
    <>
      <button
        type="button"
        className="btn sub"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        JSON を取り込む
      </button>
      <dialog ref={dialog} className="sheet" aria-label="JSON を取り込む" onClose={() => setOpen(false)}>
        <div className={styles.sheetHead}>
          <h2>JSON を取り込む</h2>
          <button type="button" className="btn quiet small" onClick={() => dialog.current?.close()}>閉じる</button>
        </div>
        <form className={styles.form} onSubmit={create}>
          <p className={styles.help}>
            動きつきスライドのアーティファクトで作った資料の JSON を選びます。中身はこのブラウザで読み、できたスライドだけを保存します。
          </p>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="JSON のファイル"
            disabled={busy !== null}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
            data-testid="motion-file"
          />
          {busy === "reading" && <p className={styles.help} role="status">読んでいます…</p>}
          {deck && (
            <fieldset className={`${styles.form} ${styles.plain}`} disabled={busy !== null}>
              <legend className="sr-only">取り込み方</legend>
              <p className={`notice ${leftOut(deck.dropped) ? "warn" : "ok"}`} role="status" data-testid="motion-summary">
                {`スライド ${deck.slides.length} 枚、動き ${deck.slides.flatMap((s) => s.els).filter((el) => el.an).length} 個を読みました。${leftOut(deck.dropped)}`}
              </p>
              <label>
                <span className={styles.label}>資料の名前</span>
                <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} />
              </label>
              <ThemePicker name="motion-template" templates={templates} error={templatesError} picked={chosen?.id} onPick={setPicked} />
              <label className={styles.check}>
                <input type="checkbox" checked={matchColors} onChange={(e) => setMatchColors(e.target.checked)} />
                色も型に合わせる（外すと、元の色のまま入れます）
              </label>
            </fieldset>
          )}
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className={styles.right}>
            <button type="submit" className="btn" disabled={busy !== null || !deck || !chosen?.theme}>
              {busy === "saving" ? "作っています…" : "作って編集する"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
