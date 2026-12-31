"use client";

import { useState } from "react";
import { loadDeck } from "@/components/editor/deck-api";
import styles from "./deck.module.css";

type Making = { kind: "idle" | "busy" } | { kind: "done"; missingPictures: number } | { kind: "failed" };

function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function PowerPointExport({ deckId }: { deckId: string }) {
  const [motion, setMotion] = useState(true);
  const [notes, setNotes] = useState(true);
  const [making, setMaking] = useState<Making>({ kind: "idle" });

  const make = async () => {
    setMaking({ kind: "busy" });
    try {
      const [deck, { buildPptx, pptxName }, { officePicture }] = await Promise.all([
        loadDeck(deckId),
        import("@/lib/export/pptx"),
        import("@/lib/export/pictures"),
      ]);
      const { bytes, missingPictures } = await buildPptx(deck, { motion, notes, now: new Date() }, officePicture);
      download(bytes, pptxName(deck.title));
      setMaking({ kind: "done", missingPictures });
    } catch {
      setMaking({ kind: "failed" });
    }
  };

  return (
    <section className={styles.exportBlock}>
      <h2 className={styles.shareState}>PowerPoint</h2>
      <p className={styles.shareNote}>文字・図形・表・グラフを、PowerPoint で直せる形で書き出します。</p>
      <label className={styles.exportCheck}>
        <input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} />
        動きも付ける（PowerPoint の近い動きに置きかえます）
      </label>
      <label className={styles.exportCheck}>
        <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
        台本をノートに入れる
      </label>
      <div className={styles.shareActions}>
        <button type="button" className={styles.toolButton} onClick={make} disabled={making.kind === "busy"}>
          {making.kind === "busy" ? "作っています…" : "PowerPoint を作る"}
        </button>
      </div>
      <p className={styles.shareNote} role="status" data-testid="export-state">
        {making.kind === "done" && "ダウンロードしました。"}
        {making.kind === "done" && making.missingPictures > 0 && `読めなかった画像 ${making.missingPictures} 個は、入っていません。`}
      </p>
      {making.kind === "failed" && (
        <p className={styles.shareNote} role="alert">
          作れませんでした。ページを開き直してから、もう一度お試しください。
        </p>
      )}
    </section>
  );
}

export function ExportPanel({ deckId, powerPoint }: { deckId: string; powerPoint: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.shareWrap}>
      <button type="button" className={styles.toolButton} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        書き出す
      </button>
      {open && (
        <div className={styles.sharePanel} role="dialog" aria-label="書き出す">
          {powerPoint && <PowerPointExport deckId={deckId} />}
          <section className={styles.exportBlock}>
            <h2 className={styles.shareState}>PDF</h2>
            <p className={styles.shareNote}>印刷の画面を開きます。送信先で「PDF に保存」を選んでください。台本は入りません。</p>
            <div className={styles.shareActions}>
              <a className={`${styles.toolButton} ${styles.editLink}`} href={`/deck/${deckId}/print`} target="_blank" rel="noopener">
                PDF にする
              </a>
            </div>
          </section>
          {!powerPoint && <p className={styles.shareNote}>この資料は PowerPoint にはできません。書き出せるのは、画面で作った資料だけです。</p>}
        </div>
      )}
    </div>
  );
}
