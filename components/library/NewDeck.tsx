"use client";

import { useRef, useState } from "react";
import { useTemplates } from "@/components/templates/useTemplates";
import type { LayoutKey } from "@/lib/canvas/layouts";
import { SCENE_KEYS } from "@/lib/canvas/scenes";
import { ThemePicker } from "./ThemePicker";
import styles from "./library.module.css";

const STARTERS: { key: string; name: string; note: string; layouts: LayoutKey[] }[] = [
  { key: "short", name: "表紙と 1 枚", note: "表紙と、箇条書きの 1 枚だけで始めます。", layouts: ["cover", "bullets"] },
  {
    key: "motion",
    name: "動きの見本",
    note: "表紙と、動きのある場面が全部入ります。気に入った枚だけ残し、文字を書きかえて使えます。",
    layouts: ["cover", ...SCENE_KEYS],
  },
  { key: "proposal", name: "提案", note: "伝えたいこと、比べる図、数字、進め方の順に並びます。", layouts: ["cover", "message", "twoCols", "cards", "numbers", "steps", "message"] },
  { key: "report", name: "報告", note: "数字とグラフを中心に並びます。", layouts: ["cover", "numbers", "barChart", "lineChart", "table", "bullets"] },
  { key: "study", name: "勉強会", note: "章の扉をはさみ、図と文章で説明します。", layouts: ["cover", "bullets", "section", "cards", "imageText", "ring", "steps"] },
];

/** 新しい資料を作る。型と、はじめに入れるスライドを選ぶ */
export function NewDeck({ label = "新しく作る", initial, className = "btn" }: {
  label?: string;
  /** はじめに選んでおく型 */
  initial?: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const { templates, error: templatesError } = useTemplates(open);
  const [picked, setPicked] = useState(initial);
  // 選んでいなければ、いちばん新しい自分の型（なければ、はじめから入っている型）
  const templateId = picked ?? templates?.[0].id;
  const [starter, setStarter] = useState(STARTERS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/canvas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, templateId, layouts: starter.layouts }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      // 編集画面は、いつも新しい中身で開く（前に開いた画面の状態を使い回さない）
      window.location.assign(`/deck/${data.id}/edit`);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "作れませんでした。もう一度お試しください。");
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      <dialog ref={dialog} className="sheet" aria-label="新しい資料を作る" onClose={() => setOpen(false)}>
        <div className={styles.sheetHead}>
          <h2>新しい資料を作る</h2>
          <button type="button" className="btn quiet small" onClick={() => dialog.current?.close()}>
            閉じる
          </button>
        </div>
        <form className={styles.form} onSubmit={create}>
          <label>
            <span className={styles.label}>資料の名前</span>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：4 月の社内勉強会" maxLength={200} />
          </label>
          <div>
            <span className={styles.label}>はじめに入れるスライド</span>
            <div style={{ marginTop: "0.5rem" }}>
              <div className="segmented" role="group" aria-label="はじめに入れるスライド">
                {STARTERS.map((s) => (
                  <button key={s.key} type="button" aria-pressed={starter === s} onClick={() => setStarter(s)}>
                    {s.name}
                  </button>
                ))}
              </div>
              <p className={styles.help}>{starter.note}</p>
            </div>
          </div>
          <ThemePicker name={`template-${initial ?? ""}`} templates={templates} error={templatesError} picked={templateId} onPick={setPicked} />
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className={styles.right}>
            <button type="submit" className="btn" disabled={busy || !templateId}>
              {busy ? "作っています…" : "作って編集する"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
