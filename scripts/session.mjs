// 手元の確かめ用：DB にユーザーとセッションを入れ、Better Auth と同じ署名のクッキーの値を作る。
// 既にいるユーザーは消さない（消すと、そのユーザーの資料も一緒に消える）。
import { createClient } from "@libsql/client";
import { webcrypto as crypto } from "node:crypto";

export const allowedEmails = (process.env.ALLOWED_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
export const db = createClient({ url: process.env.DATABASE_URL || "file:./local.db", authToken: process.env.DATABASE_AUTH_TOKEN || undefined });

export async function sessionFor(email, { verified = true } = {}) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || !email) throw new Error("BETTER_AUTH_SECRET と ALLOWED_EMAILS が要る");
  const now = Date.now();
  const found = await db.execute({ sql: "select id from user where email = ?", args: [email] });
  const uid = found.rows[0]?.id ?? crypto.randomUUID();
  if (found.rows.length === 0) {
    await db.execute({
      sql: "insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
      args: [uid, "テスト", email, verified ? 1 : 0, now, now],
    });
  } else {
    await db.execute({ sql: "update user set email_verified = ? where id = ?", args: [verified ? 1 : 0, uid] });
  }
  const token = crypto.randomUUID().replace(/-/g, "");
  await db.execute({
    sql: "insert into session (id, expires_at, token, created_at, updated_at, user_id) values (?, ?, ?, ?, ?, ?)",
    args: [crypto.randomUUID(), now + 86400000, token, now, now, uid],
  });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  return { uid, cookie: encodeURIComponent(`${token}.${Buffer.from(sig).toString("base64")}`) };
}
