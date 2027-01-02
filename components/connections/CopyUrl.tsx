"use client";

import { useState } from "react";
import styles from "./connections.module.css";

export function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };
  return (
    <div className={styles.copy}>
      <code className={styles.url} data-testid="mcp-url">{url}</code>
      <button type="button" className="btn small" onClick={copy}>{copied ? "コピーしました" : "コピー"}</button>
    </div>
  );
}
