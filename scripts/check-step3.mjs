// Step 3 の確かめ方（要件定義 4-2）のうち、Google の鍵がなくても試せるものをブラウザで試す。
// DB にユーザーとセッションを直接入れ、Better Auth と同じ署名のクッキーを作って「ログインした状態」を作る。
// 使い方: .env.local を用意し npm run db:migrate && npm run build && npm start のあと、
//   BASE_URL=http://localhost:3000/ node --env-file=.env.local scripts/check-step3.mjs
import { createClient } from "@libsql/client";
import { webcrypto as crypto } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const base = process.env.BASE_URL || "http://localhost:3000/";
const secret = process.env.BETTER_AUTH_SECRET;
const allowed = (process.env.ALLOWED_EMAILS || "").split(",")[0].trim();
const db = createClient({ url: process.env.DATABASE_URL || "file:./local.db" });
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);

async function sign(value) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return encodeURIComponent(`${value}.${Buffer.from(sig).toString("base64")}`);
}

async function makeSession(email, verified) {
  const now = Date.now();
  const uid = crypto.randomUUID();
  await db.execute({ sql: "delete from user where email = ?", args: [email] });
  await db.execute({
    sql: "insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
    args: [uid, "テスト", email, verified ? 1 : 0, now, now],
  });
  const token = crypto.randomUUID().replace(/-/g, "");
  await db.execute({
    sql: "insert into session (id, expires_at, token, created_at, updated_at, user_id) values (?, ?, ?, ?, ?, ?)",
    args: [crypto.randomUUID(), now + 86400000, token, now, now, uid],
  });
  return sign(token);
}

async function contextWith(browser, cookieValue) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookieValue) {
    await ctx.addCookies([{ name: "better-auth.session_token", value: cookieValue, url: base }]);
  }
  return ctx;
}

(async () => {
  const browser = await chromium.launch();

  // ---- ログインなし ----
  {
    const ctx = await contextWith(browser);
    const page = await ctx.newPage();
    for (const path of ["", "present", "deck/abc"]) {
      await page.goto(base + path);
      ok(`ログインなしで /${path} → ログイン画面`, new URL(page.url()).pathname === "/login", page.url());
    }
    const html = await (await ctx.request.get(base + "deck/sample", { maxRedirects: 0 })).text();
    ok("ログインなしの返事に資料の中身がない", !html.includes("HTML で書くスライド") && !html.includes("minori space とは"));
    const s = await (await ctx.request.get(base + "api/auth/get-session")).json();
    ok("ログインなしのセッション API は null", s === null, JSON.stringify(s));
    await ctx.close();
  }

  // ---- 偽のクッキー ----
  {
    const ctx = await contextWith(browser, "fake-token.fake-signature");
    const page = await ctx.newPage();
    const res = await ctx.request.get(base + "deck/sample", { maxRedirects: 0 });
    ok("偽のクッキーでも資料の中身は返らない", !(await res.text()).includes("HTML で書くスライド"));
    await page.goto(base);
    await page.waitForURL(/\/login/);
    ok("偽のクッキーはログイン画面へ", new URL(page.url()).pathname === "/login");
    await ctx.close();
  }

  // ---- 許可リストにないアカウント・確認されていないメール ----
  for (const [label, email, verified] of [
    ["許可リストにないアカウント", "stranger@example.com", true],
    ["メールが確認されていないアカウント", allowed, false],
  ]) {
    const ctx = await contextWith(browser, await makeSession(email, verified));
    const page = await ctx.newPage();
    const res = await ctx.request.get(base + "deck/sample", { maxRedirects: 0 });
    ok(`${label}：資料の中身は返らない`, !(await res.text()).includes("HTML で書くスライド"));
    await page.goto(base);
    await page.waitForURL(/\/login/);
    ok(`${label}：ログイン画面へ`, new URL(page.url()).pathname === "/login");
    await ctx.close();
  }

  // ---- 許可されたアカウント ----
  const ctx = await contextWith(browser, await makeSession(allowed, true));
  const page = await ctx.newPage();
  await page.goto(base + "deck/sample");
  await page.waitForSelector("main iframe");
  ok("許可されたアカウントで資料が見える", (await page.getByTestId("page-num").innerText()) === "1 / 5");
  await page.getByRole("button", { name: "テ" }).click();
  ok("アカウントのメニューにメール", (await page.getByRole("menu").innerText()).includes(allowed));

  // next の戻り先
  const cases = [
    ["/deck/abc", "/deck/abc"],
    ["https://evil.example.com/", "/"],
    ["//evil.example.com/", "/"],
    ["/\\evil.example.com", "/"],
    ["/settings", "/"],
    ["javascript:alert(1)", "/"],
  ];
  for (const [next, want] of cases) {
    const res = await ctx.request.get(`${base}login?next=${encodeURIComponent(next)}`, { maxRedirects: 0 });
    const body = await res.text();
    const loc = res.headers()["location"] || (body.match(/NEXT_REDIRECT;[a-z]+;([^;]+);/) || [])[1] || "";
    ok(`next=${next} の戻り先は ${want}`, loc === want, `${res.status()} ${loc}`);
  }

  // ログアウト
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await page.waitForURL(/\/login/);
  ok("ログアウトでログイン画面へ", new URL(page.url()).pathname === "/login");
  await page.goto(base);
  await page.waitForURL(/\/login/);
  ok("ログアウトのあとにもう一度開くとログイン画面", new URL(page.url()).pathname === "/login");
  const html = await (await ctx.request.get(base + "deck/sample", { maxRedirects: 0 })).text();
  ok("ログアウトのあとは資料の中身が返らない", !html.includes("HTML で書くスライド"));

  // 許可されないエラーの表示
  await page.goto(base + "login?error=NOT_ALLOWED");
  ok("許可されないときは「入れません」と出す", (await page.getByTestId("login-error").innerText()).includes("入れません"));

  await browser.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
})();
