"use client";

import { useEffect, useState } from "react";
import type { Theme } from "@/lib/canvas/schema";
import { BUILTIN_THEMES } from "@/lib/canvas/themes";

/** theme は、自分の型をまだ読んでいる間と、読めなかったときに null */
export type TemplateChoice = { id: string; name: string; theme: Theme | null; failed?: boolean };

const builtin: TemplateChoice[] = BUILTIN_THEMES.map((b) => ({ id: b.id, name: b.theme.name, theme: b.theme }));

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

/**
 * 選べる型。画像を含んで大きいので、選ぶ画面を開いたとき（enabled）に、1 つずつ取ってくる。
 * 自分の型を読み終えるまで null。読めなかったときは、はじめから入っている型だけを返す。
 */
export function useTemplates(enabled: boolean): { templates: TemplateChoice[] | null; error: string | null } {
  const [templates, setTemplates] = useState<TemplateChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const fill = (id: string, change: Partial<TemplateChoice>) =>
      setTemplates((list) => list && list.map((t) => (t.id === id ? { ...t, ...change } : t)));
    (async () => {
      const own = (await read<{ templates: { id: string; name: string }[] }>("/api/templates", signal)).templates;
      setError(null);
      setTemplates([...own.map((t) => ({ ...t, theme: null })), ...builtin]);
      for (const { id } of own) {
        await read<{ theme: Theme }>(`/api/templates/${id}`, signal).then(
          ({ theme }) => fill(id, { theme }),
          () => !signal.aborted && fill(id, { failed: true }),
        );
      }
    })().catch(() => {
      if (signal.aborted) return;
      setTemplates(builtin);
      setError("自分の型を読み込めませんでした。開き直すと、もう一度読み込みます。");
    });
    return () => controller.abort();
  }, [enabled]);
  return { templates, error };
}
