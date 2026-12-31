import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { MAX_REQUEST_BYTES } from "./schema";

export const NO_STORE = { "Cache-Control": "private, no-store" };
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** 送られてきた JSON を、大きさと形を確かめてから返す。合わなければ、そのまま返せる応答を返す */
export async function readJson<T extends z.ZodType>(
  request: NextRequest,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  const tooBig = () => ({ ok: false as const, response: fail(413, "大きすぎて送れません。画像を減らすか、小さくしてください。") });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_REQUEST_BYTES) return tooBig();
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_REQUEST_BYTES) return tooBig();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, response: fail(400, "送られてきたデータを読めませんでした。") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, response: fail(422, `データの形が合いません（${issue?.path.join(".") || "全体"}）`) };
  }
  return { ok: true, data: parsed.data };
}

export const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
