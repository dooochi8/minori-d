import styles from "./deck.module.css";

/** スライドの本文を取れなかったときに、舞台の場所に出す */
export function SlideLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={styles.loadError} role="alert">
      <p>このスライドを読み込めませんでした。</p>
      <button type="button" className={styles.toolButton} onClick={onRetry}>
        もう一度
      </button>
    </div>
  );
}
