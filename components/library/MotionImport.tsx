"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/components/editor/deck-api";
import { Saver, type SaveState, type Snapshot } from "@/components/editor/saver";
import { useTemplates } from "@/components/templates/useTemplates";
import type { Theme } from "@/lib/canvas/schema";
import { MAX_TITLE_LENGTH } from "@/lib/deck/limits";
import type { Change, MotionDeck } from "@/lib/motion-deck/read";
import { ThemePicker } from "./ThemePicker";
import styles from "./library.module.css";

async function readFile(file: File): Promise<MotionDeck> {
  const [{ MAX_DECK_BYTES, MotionDeckError, readMotionDeck }, { embedPicture }] = await Promise.all([
    import("@/lib/motion-deck/read"),
    import("@/lib/motion-deck/picture"),
  ]);
  if (file.size > MAX_DECK_BYTES) throw new MotionDeckError(`ファイルが大きすぎます（${MAX_DECK_BYTES / 1024 / 1024} MiB まで）。`);
  return readMotionDeck(await file.text(), embedPicture);
}

async function fitted(deck: MotionDeck, title: string, theme: Theme, matchColors: boolean): Promise<Snapshot> {
  const { fitToTheme } = await import("@/lib/motion-deck/fit");
  return { title, theme, slides: fitToTheme(deck.slides, theme, { matchColors }) };
}

function byPage(changes: Change[]): string[] {
  return [...new Set(changes.map((c) => c.page))].map((page) => {
    const here = changes.filter((c) => c.page === page).map((c) => c.what);
    const counted = [...new Set(here)].map((what) => [what, here.filter((w) => w === what).length] as const);
    return `${page} 枚目：${counted.map(([what, n]) => (n > 1 ? `${what} ${n} 個` : what)).join("、")}`;
  });
}

function whyStopped(state: SaveState | null): string {
  if (state?.kind === "conflict") return "ほかの画面で直されたので、止めました。もう一度押すと、新しい資料として作ります。途中までの資料は、一覧に残っています。";
  if (state?.kind === "failed" && state.gone) return "途中までの資料が見つかりません。もう一度押すと、新しい資料として作ります。";
  return `${state?.kind === "failed" && state.message ? state.message : "保存できませんでした。"}もう一度押すと、続きから保存します。途中までの資料は、一覧に残っています。`;
}

type Work = { from: string; snapshot: Snapshot; saver?: Saver };

export function MotionImport() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const { templates, error: templatesError } = useTemplates(open);
  const [picked, setPicked] = useState<string>();
  const chosen = templates?.find((t) => t.id === picked) ?? templates?.find((t) => !t.failed);
  const [matchColors, setMatchColors] = useState(true);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<{ name: string; deck?: MotionDeck } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestFile = useRef<File>(undefined);
  const work = useRef<Work>(undefined);
  const lastSave = useRef<SaveState>(null);
  const deck = file?.deck;

  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && work.current) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const onFile = async (next: File | undefined) => {
    if (!next) return;
    latestFile.current = next;
    work.current = undefined;
    setFile({ name: next.name });
    setError(null);
    try {
      const read = await readFile(next);
      if (latestFile.current !== next) return;
      setFile({ name: next.name, deck: read });
      setTitle((read.title || next.name.replace(/\.json$/i, "")).slice(0, MAX_TITLE_LENGTH));
    } catch (e) {
      if (latestFile.current !== next) return;
      setFile(null);
      setError(e instanceof Error && e.name === "MotionDeckError" ? e.message : "ファイルを読めませんでした。もう一度お試しください。");
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deck || !chosen?.theme) return;
    setSaving(true);
    setError(null);
    const from = JSON.stringify([title, chosen.id, matchColors]);
    try {
      if (work.current?.from !== from) {
        const snapshot = await fitted(deck, title.trim() || "無題の資料", chosen.theme, matchColors);
        work.current = { from, snapshot, saver: work.current?.saver };
      }
      const { snapshot, saver = await Saver.create(snapshot.title, snapshot.theme, (state) => { lastSave.current = state; }) } = work.current;
      work.current.saver = saver;
      if (await saver.flush(() => snapshot)) {
        window.location.assign(`/deck/${saver.id}/edit`);
        return;
      }
      const state = lastSave.current;
      if (saver.stopped || (state?.kind === "failed" && state.gone)) work.current = undefined;
      setError(whyStopped(state));
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : "作れませんでした。もう一度お試しください。");
    }
    setSaving(false);
  };

  const notes = byPage(deck?.changes ?? []);
  const motions = deck?.slides.flatMap((s) => s.els).filter((el) => el.an).length;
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
      <dialog ref={dialog} className="sheet" aria-label="JSON を取り込む" onClose={() => setOpen(false)} onCancel={(e) => saving && e.preventDefault()}>
        <div className={styles.sheetHead}>
          <h2>JSON を取り込む</h2>
          <button type="button" className="btn quiet small" disabled={saving} onClick={() => dialog.current?.close()}>閉じる</button>
        </div>
        <form className={styles.form} onSubmit={create}>
          <p className={styles.help}>
            動きつきスライドのアーティファクトで作った資料の JSON を選びます。中身はこのブラウザで読み、できたスライドだけを保存します。
          </p>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="JSON のファイル"
            disabled={saving}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
            data-testid="motion-file"
          />
          <div role="status" data-testid="motion-summary">
            {file && !deck && <p className={styles.help}>{`「${file.name}」を読んでいます…`}</p>}
            {file && deck && (
              <div className={`notice ${notes.length ? "warn" : "ok"}`}>
                {`「${file.name}」から、スライド ${deck.slides.length} 枚、動き ${motions} 個を読みました。`}
                {notes.length > 0 && (
                  <>
                    次のものは、そのままでは入りません。
                    <ul className={styles.changes}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
                  </>
                )}
              </div>
            )}
          </div>
          {deck && (
            <fieldset className={`${styles.form} ${styles.plain}`} disabled={saving}>
              <legend className="sr-only">取り込み方</legend>
              <label>
                <span className={styles.label}>資料の名前</span>
                <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TITLE_LENGTH} />
              </label>
              <ThemePicker name="motion-template" templates={templates} error={templatesError} picked={chosen?.id} onPick={setPicked} />
              <label className={styles.check}>
                <input type="checkbox" checked={matchColors} onChange={(e) => setMatchColors(e.target.checked)} />
                色も型に合わせる（外すと元の色のまま入れ、読みにくい所だけ直します）
              </label>
            </fieldset>
          )}
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className={styles.right}>
            <button type="submit" className="btn" disabled={saving || !deck || !chosen?.theme}>
              {saving ? "作っています…" : "作って編集する"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
