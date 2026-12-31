"use client";

import { useEffect, useState, useTransition } from "react";
import { createShare, revokeShare, shareStatus } from "@/app/actions";
import styles from "./deck.module.css";

const dateFmt = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

/** 持ち主用の共有の画面。公開範囲は「自分だけ」と「リンクを知っている人」の 2 段 */
export function SharePanel({ deckId }: { deckId: string }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{ active: true; expiresAt: string } | { active: false; expiresAt: null } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    let alive = true;
    shareStatus(deckId).then(
      (s) => alive && setStatus(s),
      () => alive && setError("共有の状態を読み込めませんでした。開き直してください。"),
    );
    return () => {
      alive = false;
    };
  }, [open, deckId]);

  const create = () =>
    start(async () => {
      setError(null);
      const link = await createShare(deckId).catch(() => null);
      if (!link) {
        setError("リンクを作れませんでした。ページを開き直してから、もう一度お試しください。");
        return;
      }
      setUrl(new URL(link.path, window.location.origin).href);
      setCopied(false);
      setStatus({ active: true, expiresAt: link.expiresAt });
    });

  const revoke = () =>
    start(async () => {
      setError(null);
      const { ok } = await revokeShare(deckId).catch(() => ({ ok: false }));
      if (!ok) {
        setError("自分だけに戻せませんでした。リンクはまだ有効です。ページを開き直してから、もう一度お試しください。");
        return;
      }
      setUrl(null);
      setStatus({ active: false, expiresAt: null });
    });

  const copy = async () => {
    if (!url) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("コピーできませんでした。URL を選んでコピーしてください。");
    }
  };

  return (
    <div className={styles.shareWrap}>
      <button type="button" className={styles.toolButton} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        共有
      </button>
      {open && (
        <div className={styles.sharePanel} role="dialog" aria-label="共有">
          <p className={styles.shareState} data-testid="share-state">
            {status === null
              ? "読み込んでいます…"
              : status.active
                ? `リンクを知っている人が見られます（期限：${dateFmt.format(new Date(status.expiresAt))}）`
                : "自分だけ（共有していません）"}
          </p>
          {url && (
            <div className={styles.shareUrl}>
              <input readOnly value={url} data-testid="share-url" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className={styles.toolButton} onClick={copy}>
                {copied ? "コピーしました" : "コピー"}
              </button>
              <p className={styles.shareNote}>この URL はいまだけ表示されます。なくしたらリンクを作り直してください。</p>
            </div>
          )}
          <div className={styles.shareActions}>
            <button type="button" className={styles.toolButton} onClick={create} disabled={pending || status === null}>
              {status?.active ? "リンクを作り直す（古いリンクは無効）" : "リンクを作る（30 日）"}
            </button>
            {status?.active && (
              <button type="button" className={styles.toolButton} onClick={revoke} disabled={pending}>
                自分だけに戻す
              </button>
            )}
          </div>
          {error && (
            <p className={styles.shareNote} role="alert">
              {error}
            </p>
          )}
          <p className={styles.shareNote}>
            共有のページには台本は出ません。無効にしても、すでに見た人が保存したものは消せません。
          </p>
        </div>
      )}
    </div>
  );
}
