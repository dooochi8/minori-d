import "server-only";
import source from "../../samples/valid.html?raw";
import type { Slide } from "./types";
import { validateDeckHtml } from "./validate";

export const SAMPLE_DECK_ID = "sample";

type SampleDeck = { id: string; title: string; slides: Slide[] };
let parsed: SampleDeck | undefined;

/** 同梱の正しいサンプル（samples/valid.html）。取り込みと同じ検査を通して読む */
export function loadSampleDeck(): SampleDeck {
  if (parsed) return parsed;
  const result = validateDeckHtml(source);
  if (!result.ok) throw new Error("同梱のサンプルが約束に合っていない");
  parsed = { id: SAMPLE_DECK_ID, title: "サンプル資料（同梱）", slides: result.slides };
  return parsed;
}
