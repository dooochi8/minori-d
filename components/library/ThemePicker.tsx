import { ThemeThumb } from "@/components/deck/SlideView";
import type { TemplateChoice } from "@/components/templates/useTemplates";
import styles from "./library.module.css";

export function ThemePicker({ name, templates, error, picked, onPick }: {
  name: string;
  templates: TemplateChoice[] | null;
  error: string | null;
  picked: string | undefined;
  onPick: (id: string) => void;
}) {
  return (
    <div>
      <span className={styles.label}>型</span>
      <fieldset className={styles.themes} style={{ marginTop: "0.75rem" }}>
        <legend className="sr-only">型を選ぶ</legend>
        {templates?.map((t) => (
          <label key={t.id} className={styles.themeOption}>
            <input type="radio" name={name} value={t.id} checked={picked === t.id} onChange={() => onPick(t.id)} />
            <span className={styles.preview} style={{ display: "block" }}>{t.theme && <ThemeThumb theme={t.theme} />}</span>
            <span className={styles.themeName}>{t.name}{t.failed ? "（読み込めませんでした）" : !t.theme && "（読み込み中）"}</span>
          </label>
        ))}
      </fieldset>
      {!templates && <p className={styles.help}>型を読み込んでいます…</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  );
}
