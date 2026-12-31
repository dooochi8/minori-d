"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MAX_FILE_BYTES } from "@/lib/deck/limits";
import styles from "./library.module.css";

/** HTML の資料を取り込む（ファイルを選ぶか、貼り付ける） */
export function ImportPanel() {
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setErrors([]);
    setFileName(null);
    setHtml("");
    if (file.size > MAX_FILE_BYTES) {
      setErrors(["ファイル全体：ファイルが 1 MiB を超えている"]);
      return;
    }
    try {
      setHtml(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
      setFileName(file.name);
    } catch {
      setErrors(["ファイル全体：UTF-8 の文字として読めない。UTF-8 で保存し直してください"]);
    }
  };

  const submit = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const res = await fetch("/api/decks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, title: title || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201 && data.id) {
        router.push(`/deck/${data.id}`);
        router.refresh();
        return;
      }
      setErrors(Array.isArray(data.errors) ? data.errors : [data.error ?? `取り込めませんでした（${res.status}）`]);
    } catch {
      setErrors(["通信に失敗しました。もう一度お試しください。"]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className={styles.primary} onClick={() => setOpen(true)}>
        HTML を取り込む
      </button>
    );
  }

  return (
    <div className={styles.importPanel} role="dialog" aria-label="HTML を取り込む">
      <div className={styles.importHead}>
        <strong>HTML を取り込む</strong>
        <button type="button" className={styles.linkButton} onClick={() => setOpen(false)}>
          閉じる
        </button>
      </div>
      <p className={styles.help}>
        section.dd-page を並べた HTML の断片を、ファイルで選ぶか下に貼り付けます。1 MiB・20 枚まで。
      </p>
      <input
        type="file"
        accept=".html,.htm,text/html"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          // 直した同じファイルをもう一度選べるように、空に戻す
          e.target.value = "";
        }}
        data-testid="import-file"
      />
      {fileName && <p className={styles.help}>選んだファイル：{fileName}</p>}
      <textarea
        className={styles.textarea}
        value={html}
        onChange={(e) => {
          setHtml(e.target.value);
          setFileName(null);
        }}
        placeholder={'<section class="dd-page">…</section>'}
        rows={8}
        data-testid="import-html"
      />
      <input
        className={styles.input}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="資料名（空なら 1 枚目の目次の名前）"
        data-testid="import-title"
      />
      {errors.length > 0 && (
        <ul className={styles.errors} role="alert" data-testid="import-errors">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      <button type="button" className={styles.primary} onClick={submit} disabled={busy || !html.trim()}>
        {busy ? "取り込んでいます…" : "取り込む"}
      </button>
    </div>
  );
}
