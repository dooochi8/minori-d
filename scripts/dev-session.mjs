// 手元の確かめ用：許可リストの最初のメールでユーザーとセッションを DB に作り、署名つきのクッキーの値を出す。
// 使い方: node --env-file=.env.local scripts/dev-session.mjs
// 出た値を SESSION_COOKIE に入れて scripts/check-step1.cjs・check-step2.cjs を動かす。
import { createClient } from "@libsql/client";
import { webcrypto as crypto } from "node:crypto";

const secret = process.env.BETTER_AUTH_SECRET;
const email = (process.env.ALLOWED_EMAILS || "").split(",")[0].trim();
if (!secret || !email) throw new Error("BETTER_AUTH_SECRET と ALLOWED_EMAILS が要る");
const db = createClient({ url: process.env.DATABASE_URL || "file:./local.db" });
const now = Date.now();
const existing = await db.execute({ sql: "select id from user where email = ?", args: [email] });
let uid = existing.rows[0]?.id;
if (!uid) {
  uid = crypto.randomUUID();
  await db.execute({
    sql: "insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)",
    args: [uid, "テスト", email, now, now],
  });
}
const token = crypto.randomUUID().replace(/-/g, "");
await db.execute({
  sql: "insert into session (id, expires_at, token, created_at, updated_at, user_id) values (?, ?, ?, ?, ?, ?)",
  args: [crypto.randomUUID(), now + 86400000, token, now, now, uid],
});
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
console.log(encodeURIComponent(`${token}.${Buffer.from(sig).toString("base64")}`));
