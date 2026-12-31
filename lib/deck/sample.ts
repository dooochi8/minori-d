import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import type { Slide } from "./types";
import { validateDeckHtml } from "./validate";

export const SAMPLE_DECK_ID = "sample";

/** 同梱の正しいサンプル（samples/valid.html）。取り込みと同じ検査を通して読む */
export async function loadSampleDeck(): Promise<{ id: string; title: string; slides: Slide[] }> {
  "use cache";
  cacheLife("max");
  const source = await readFile(path.join(process.cwd(), "samples", "valid.html"), "utf8");
  const result = validateDeckHtml(source);
  if (!result.ok) throw new Error("同梱のサンプルが約束に合っていない");
  return { id: SAMPLE_DECK_ID, title: "サンプル資料（同梱）", slides: result.slides };
}
