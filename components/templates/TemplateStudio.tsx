"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeThumb } from "@/components/deck/SlideView";
import { NewDeck } from "@/components/library/NewDeck";
import { BrandError, type BrandDraft } from "@/lib/brand/draft";
import { shrinkImage } from "@/lib/canvas/image";
import type { TemplateSummary } from "@/lib/canvas/store";
import { ThemeEditor } from "./ThemeEditor";
import styles from "./templates.module.css";

const MAX_FILE = 200 * 1024 * 1024;
type Draft = BrandDraft & { id: string | null };

/** 会社の型の一覧・読み込み・手直し */
export function TemplateStudio({ templates }: { templates: TemplateSummary[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const read = async (file: File) => {
    setError(null);
    if (file.size > MAX_FILE) {
      setError("ファイルが大きすぎます（200 MB まで）。");
      return;
    }
    setBusy(`${file.name} を読んでいます…`);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      let result: BrandDraft;
      if (isPdf) {
        const { readPdf } = await import("@/lib/brand/pdf");
        result = await readPdf(bytes, file.name, (done, total) => setBusy(`${total} ページのうち ${done} ページを読みました…`));
      } else {
        const { readPptx } = await import("@/lib/brand/pptx");
        result = await readPptx(bytes, (blob, { max, crop }) => shrinkImage(blob, max, crop), file.name);
      }
      setDraft({ ...result, id: null });
      window.scrollTo(0, 0);
    } catch (e) {
      if (!(e instanceof BrandError)) console.error(e);
      setError(e instanceof BrandError ? e.message : "読み取れませんでした。PowerPoint（.pptx）か PDF を選んでください。");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/templates/${id}`, { method: "DELETE" }).catch(() => null);
    setRemoving(null);
    if (!res?.ok) setError("型を消せませんでした。もう一度お試しください。");
    router.refresh();
  };

  if (draft) {
    return (
      <ThemeEditor
        key={draft.id ?? "new"}
        id={draft.id}
        initial={draft.theme}
        palette={draft.palette}
        notes={draft.notes}
        onClose={(saved) => {
          setDraft(null);
          if (saved) router.refresh();
        }}
      />
    );
  }

  return (
    <>
      <div className={styles.hero}>
        <h1>会社の型</h1>
        <p>ふだん使っている PowerPoint か PDF を入れると、色・書体・ロゴ・背景・見出しの場所を読み取って、その会社のスライドの型を作ります。</p>
      </div>
      <div
        className={styles.drop}
        data-over={over ? "" : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f && !busy) void read(f);
        }}
      >
        <div>
          <strong role="status">{busy ?? "PowerPoint・PDF をここに落とす"}</strong>
          <p>ファイルはこのブラウザの中だけで読み、どこにも送りません。保存されるのは、できあがった型（色・書体・ロゴ・背景の画像）だけです。</p>
        </div>
        <button type="button" className="btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>ファイルを選ぶ</button>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".pptx,.potx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          data-testid="brand-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <ul className={styles.list} data-testid="template-list">
        {templates.map((t) => (
          <li key={t.id} data-template-id={t.id}>
            <div className={styles.trio}>
              <span><ThemeThumb theme={t.theme} /></span>
              <span><ThemeThumb theme={t.theme} layout="section" /></span>
              <span><ThemeThumb theme={t.theme} layout="cards" /></span>
            </div>
            <h2>{t.name}</h2>
            {removing === t.id ? (
              <div className={styles.actions}>
                <span className={styles.ask}>この型を消しますか？ 作った資料は残ります。</span>
                <button type="button" className="btn small" onClick={() => void remove(t.id)}>消す</button>
                <button type="button" className="btn quiet small" onClick={() => setRemoving(null)}>やめる</button>
              </div>
            ) : (
              <div className={styles.actions}>
                <NewDeck templates={templates} initial={t.id} label="この型で作る" className="btn sub small" />
                <button
                  type="button"
                  className="btn quiet small"
                  onClick={() => setDraft({ id: t.builtin ? null : t.id, theme: t.builtin ? { ...t.theme, name: `${t.theme.name} の写し` } : t.theme, palette: [], notes: [] })}
                >
                  {t.builtin ? "写して直す" : "直す"}
                </button>
                {!t.builtin && <button type="button" className="btn quiet small" onClick={() => setRemoving(t.id)}>消す</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
