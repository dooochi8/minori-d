// Step 3 の確かめ方（要件定義 4-2）のうち、Google の鍵がなくても試せるものをブラウザで試す。
// DB にユーザーとセッションを直接入れ、Better Auth と同じ署名のクッキーを作って「ログインした状態」を作る。
// 使い方: pnpm drive step3
import { createRequire } from "node:module";
import { allowedEmails, sessionFor } from "./session.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const base = process.env.BASE_URL || "http://localhost:3000/";
const [allowed] = allowedEmails;
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);

async function contextWith(browser, cookieValue) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookieValue) {
    await ctx.addCookies([{ name: "better-auth.session_token", value: cookieValue, url: base }]);
  }
  return ctx;
}

const drawn = (image) => image.evaluate((img) => img.decode().then(() => img.naturalWidth > 0, () => false));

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
    await page.goto(base + "login");
    const logos = await page.evaluate(() => [
      document.querySelector('link[rel="icon"]')?.href,
      document.querySelector('link[rel="apple-touch-icon"]')?.href,
      document.querySelector("main img")?.src,
    ]);
    const replies = await Promise.all(
      logos.map(async (url) => {
        if (!url) return { image: false, line: "リンクなし" };
        const res = await ctx.request.get(url, { maxRedirects: 0 });
        const type = res.headers()["content-type"] ?? "";
        return { image: res.ok() && type.startsWith("image/"), line: `${new URL(url).pathname} ${res.status()} ${type}` };
      }),
    );
    ok("ログインなしでもロゴとアイコンが読める", replies.every((reply) => reply.image), replies.map((reply) => reply.line).join(", "));
    ok("ログイン画面にロゴの絵が出る", await drawn(page.locator("main img")));
    for (const path of ["login", "api/auth/get-session", "s/unknown"]) {
      const headers = (await ctx.request.get(base + path)).headers();
      const line = ["content-security-policy", "x-frame-options", "x-content-type-options"].map((key) => headers[key]).join(" / ");
      ok(`/${path} は枠に入れられず、種類も推測させない`, line.startsWith("frame-ancestors 'none'") && line.endsWith("/ DENY / nosniff"), line);
    }
    await ctx.close();
  }

  // ---- ログインの回数制限 ----
  {
    const ctx = await contextWith(browser);
    const signIn = async (ip) => {
      const res = await ctx.request.post(base + "api/auth/sign-in/social", {
        headers: { "cf-connecting-ip": ip, origin: new URL(base).origin },
        data: { provider: "google", callbackURL: "/" },
      });
      return res.status();
    };
    const statuses = [await signIn("203.0.113.1")];
    while (statuses.at(-1) === 200 && statuses.length < 20) statuses.push(await signIn("203.0.113.1"));
    ok("続けて何度もログインを始めると止まる", statuses.length > 1 && statuses.at(-1) === 429, statuses.join());
    const other = await signIn("203.0.113.2");
    ok("ほかの接続元が止まっても、自分は始められる", other === 200, String(other));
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
    const ctx = await contextWith(browser, (await sessionFor(email, { verified })).cookie);
    const page = await ctx.newPage();
    const res = await ctx.request.get(base + "deck/sample", { maxRedirects: 0 });
    ok(`${label}：資料の中身は返らない`, !(await res.text()).includes("HTML で書くスライド"));
    await page.goto(base);
    await page.waitForURL(/\/login/);
    ok(`${label}：ログイン画面へ`, new URL(page.url()).pathname === "/login");
    await ctx.close();
  }

  // ---- 許可されたアカウント ----
  const ctx = await contextWith(browser, (await sessionFor(allowed)).cookie);
  const page = await ctx.newPage();
  await page.goto(base);
  ok("一覧にロゴの絵が出る", await drawn(page.locator("header img").first()));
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

  await page.goto(base + "login?error=constructor");
  ok("知らないエラーの名前でもログイン画面が出る", (await page.getByTestId("login-error").innerText()).includes("ログインできませんでした"));

  await browser.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
})();
