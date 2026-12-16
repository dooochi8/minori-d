import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { splitDeck } from "./parse";

/** 同梱の正しいサンプル（samples/valid.html）を読んでページに分ける */
export async function loadSampleDeck() {
  "use cache";
  cacheLife("max");
  const source = await readFile(path.join(process.cwd(), "samples", "valid.html"), "utf8");
  return { id: "sample", title: "サンプル資料", slides: splitDeck(source) };
}
