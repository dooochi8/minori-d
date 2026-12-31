"use client";

import { useState } from "react";
import { loadDeck } from "@/components/editor/deck-api";
import type { Exported } from "@/lib/export/pptx";
import { HeaderPanel } from "./HeaderPanel";
import styles from "./deck.module.css";

export type PowerPointAccess = "available" | "archived" | "imported";
type Making = { kind: "idle" | "busy" | "failed" } | ({ kind: "done" } & Omit<Exported, "bytes">);

const REFUSAL: Record<Exclude<PowerPointAccess, "available">, string> = {
  archived: "アーカイブした資料は、元に戻すと PowerPoint にできます。",
  imported: "取り込んだ HTML の資料は、PowerPoint にはできません。",
};

function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function makePowerPoint(deckId: string, choices: { motion: boolean; notes: boolean }): Promise<Making> {
  const [deck, { buildPptx, pptxName }, { officePicture }] = await Promise.all([
    loadDeck(deckId),
    import("@/lib/export/pptx"),
    import("@/lib/export/pictures"),
  ]);
  const { bytes, ...result } = await buildPptx(deck, { ...choices, now: new Date() }, officePicture);
  download(bytes, pptxName(deck.title));
  return { kind: "done", ...result };
}

function resultText(making: Making): string {
  if (making.kind !== "done") return "";
  return [
    "ダウンロードしました。",
    making.missingPictures > 0 ? `読めなかった画像 ${making.missingPictures} 個は、入っていません。` : "",
    making.straightened > 0 ? `傾けた表・グラフ ${making.straightened} 個は、まっすぐに戻しました。` : "",
  ].join("");
}

export function ExportPanel({ deckId, powerPoint }: { deckId: string; powerPoint: PowerPointAccess }) {
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState({ motion: true, notes: true });
  const [making, setMaking] = useState<Making>({ kind: "idle" });
  const busy = making.kind === "busy";

  const choose = (change: Partial<typeof choices>) => {
    setChoices({ ...choices, ...change });
    setMaking({ kind: "idle" });
  };
  const make = async () => {
    setMaking({ kind: "busy" });
    setMaking(await makePowerPoint(deckId, choices).catch((): Making => ({ kind: "failed" })));
  };

  return (
    <HeaderPanel label="書き出す" open={open} onOpen={setOpen}>
      <section className={styles.exportBlock}>
        <h2 className={styles.shareState}>PowerPoint</h2>
        {powerPoint === "available" ? (
          <>
            <p className={styles.shareNote}>文字・図形・表・グラフを、PowerPoint で直せる形にします。</p>
            <label className={styles.exportCheck}>
              <input type="checkbox" checked={choices.motion} disabled={busy} onChange={(e) => choose({ motion: e.target.checked })} />
              動きも付ける（PowerPoint の近い動きに置きかえます）
            </label>
            <label className={styles.exportCheck}>
              <input type="checkbox" checked={choices.notes} disabled={busy} onChange={(e) => choose({ notes: e.target.checked })} />
              台本をノートに入れる
            </label>
            <div className={styles.shareActions}>
              <button type="button" className={styles.toolButton} onClick={make} disabled={busy}>
                {busy ? "作っています…" : "PowerPoint を作る"}
              </button>
            </div>
            <p className={styles.shareNote} role="status" data-testid="export-state">
              {resultText(making)}
            </p>
            {making.kind === "failed" && (
              <p className={styles.shareNote} role="alert">
                作れませんでした。ページを開き直してから、もう一度お試しください。
              </p>
            )}
          </>
        ) : (
          <p className={styles.shareNote}>{REFUSAL[powerPoint]}</p>
        )}
      </section>
      <section className={styles.exportBlock}>
        <h2 className={styles.shareState}>PDF</h2>
        <p className={styles.shareNote}>印刷の画面を開きます。送信先で「PDF に保存」を選んでください。台本は入りません。</p>
        <div className={styles.shareActions}>
          <a className={`${styles.toolButton} ${styles.editLink}`} href={`/deck/${deckId}/print`} target="_blank" rel="noopener">
            PDF にする
          </a>
        </div>
      </section>
    </HeaderPanel>
  );
}
