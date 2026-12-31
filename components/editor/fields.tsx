"use client";

import { useState } from "react";
import { COLOR_TOKENS, type Color, type Theme } from "@/lib/canvas/schema";
import styles from "./editor.module.css";

const TOKEN_NAMES: Record<(typeof COLOR_TOKENS)[number], string> = {
  bg: "背景", surface: "カード", soft: "淡い色", ink: "文字", muted: "補足の文字", line: "線",
  accent: "主役の色", onAccent: "主役の上の文字", accent2: "2 番目の色", accent3: "3 番目の色",
};

type NumberProps = { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number };

/** 打っている途中の空や「-」は受け止めて、数になったときだけ渡す */
export function NumberInput({ value, onChange, min, max, step, label }: {
  value: number; onChange: (n: number) => void; min: number; max: number; step: number | "any";
  /** 見える名前が別にあるときは書かない */
  label?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      value={draft ?? String(value)}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = e.target.valueAsNumber;
        if (Number.isFinite(n)) onChange(Math.min(Math.max(n, min), max));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function NumberField({ label, value, onChange, min = -3000, max = 4000, step = 1 }: NumberProps) {
  return (
    <label className={styles.num}>
      <span>{label}</span>
      <NumberInput value={Math.round(value * 100) / 100} onChange={onChange} min={min} max={max} step={step} />
    </label>
  );
}

/** 型の色から選ぶ。型にない色は「ほかの色」で指定する */
export function ColorField({ label, value, theme, onChange, none }: {
  label: string;
  value: Color | null;
  theme: Theme;
  onChange: (c: Color) => void;
  /** 「なし」を選べるとき */
  none?: () => void;
}) {
  const custom = value?.startsWith("#") ? value : null;
  return (
    <div className={styles.colorField}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.swatches}>
        {none && <button type="button" className={`${styles.swatch} ${styles.swatchNone}`} aria-pressed={value === null} aria-label={`${label}：なし`} title="なし" onClick={none} />}
        {COLOR_TOKENS.map((t) => (
          <button
            key={t}
            type="button"
            className={styles.swatch}
            style={{ background: theme.colors[t] }}
            aria-pressed={value === t}
            aria-label={`${label}：${TOKEN_NAMES[t]}`}
            title={TOKEN_NAMES[t]}
            onClick={() => onChange(t)}
          />
        ))}
        <label className={`${styles.swatch} ${styles.swatchCustom}`} style={custom ? { background: custom } : undefined} data-on={custom ? "" : undefined} title="ほかの色">
          <input type="color" value={custom ?? "#a65c3a"} onChange={(e) => onChange(e.target.value as Color)} aria-label={`${label}：ほかの色`} />
        </label>
      </div>
    </div>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={`segmented ${styles.choice}`} role="group" aria-label={label}>
        {options.map(([v, name]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
