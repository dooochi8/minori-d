import type { SlideDoc, Theme } from "@/lib/canvas/schema";
import type { CanvasDeck, CanvasHead, CanvasPage } from "@/lib/canvas/store";

/** 画面で作った資料の、読み込みと保存の通信 */

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? "", res.status);
  if (data === null) throw new Error("応答を読めない");
  return data;
}
const send = <T>(method: "POST" | "PUT", url: string, body: unknown) =>
  call<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export type DeckPatch = { rev: number; saveId: string; title?: string; theme?: Theme; slides: SlideDoc[]; order?: string[] };

export const loadHead = (id: string, signal?: AbortSignal) => call<CanvasHead>(`/api/canvas/${id}`, { signal });

/** 保存して、新しい版を返す */
export const putDeck = async (id: string, patch: DeckPatch): Promise<number> =>
  (await send<{ rev: number }>("PUT", `/api/canvas/${id}`, patch)).rev;

/** 見出しだけの 1 枚がある、新しい資料を作る */
export const createDeck = async (title: string): Promise<string> =>
  (await send<{ id: string }>("POST", "/api/canvas", { title, templateId: "builtin-minori", layouts: ["blank"] })).id;

const LOAD_TRIES = 3;

/** 資料の全部を、何回かに分けて読む。読んでいる間に保存されて版が変わったら、最初から読み直す */
export async function loadDeck(id: string, signal?: AbortSignal): Promise<CanvasDeck> {
  for (let i = 0; i < LOAD_TRIES; i++) {
    const head = await loadHead(id, signal);
    const slides: SlideDoc[] = [];
    let from: number | null = 0;
    while (from !== null) {
      const page: CanvasPage = await call<CanvasPage>(`/api/canvas/${id}/slides?from=${from}`, { signal });
      if (page.rev !== head.rev) break;
      slides.push(...page.slides);
      from = page.next;
    }
    if (from === null) return { ...head, slides };
  }
  throw new Error("読んでいる間に、何度も保存された");
}
