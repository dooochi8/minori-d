// Step 5 の確かめ方（要件定義 4-2）を試す。共有リンク（期限・無効・作り直し・アーカイブ）と、台本が漏れないこと。
// 使い方: pnpm drive step5
import { readFileSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";
import { createRequire } from "node:module";
import { allowedEmails, db, sessionFor } from "./session.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const base = process.env.BASE_URL || "http://localhost:3000/";
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
const NOTES = ["こんにちは。今日は minori space", "画像が出ていることを確かめます", "四隅の目印が欠けない"];

(async () => {
  const browser = await chromium.launch();
  const owner = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await owner.addCookies([{ name: "better-auth.session_token", value: (await sessionFor(allowedEmails[0])).cookie, url: base }]);
  const anon = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  // 資料を取り込む
  const res = await owner.request.post(base + "api/decks", { data: { html: readFileSync("samples/valid.html", "utf8"), title: "共有の確かめ" } });
  const { id } = await res.json();
  const p = await owner.newPage();

  const openShare = async () => {
    await p.goto(base + `deck/${id}`);
    await p.getByRole("button", { name: "共有" }).click();
    await p.getByTestId("share-state").filter({ hasNotText: "読み込んでいます" }).waitFor();
  };
  const makeLink = async () => {
    await openShare();
    await p.getByRole("button", { name: /リンクを作/ }).click();
    await p.getByTestId("share-url").waitFor();
    return p.getByTestId("share-url").inputValue();
  };
  const status = async (url) => (await anon.request.get(url, { maxRedirects: 0 })).status();
  const apiOf = (url, n = 1) => url.replace("/s/", "/api/s/") + `/slides/${n}`;

  // ---- 既定はオフ ----
  await openShare();
  ok("共有は既定でオフ", (await p.getByTestId("share-state").innerText()).includes("自分だけ"));
  const deckRow = await db.execute({ sql: "select visibility from deck where id = ?", args: [id] });
  ok("新しい資料の公開範囲は private", deckRow.rows[0].visibility === "private");

  // ---- リンクを作る ----
  const url1 = await makeLink();
  ok("リンクは作ったときに URL の全部を見せる", /\/s\/[A-Za-z0-9_-]{43}$/.test(url1), url1);
  const token1 = url1.split("/s/")[1];
  const stored = await db.execute({ sql: "select token_hash from share_link where deck_id = ?", args: [id] });
  ok("DB にはトークンそのものではなくハッシュ", stored.rows.length === 1 && stored.rows[0].token_hash !== token1 && /^[0-9a-f]{64}$/.test(stored.rows[0].token_hash));
  ok("トークンは 256 ビット（base64url 43 文字）", token1.length === 43);
  ok("共有の画面に「保存したものは消せません」", (await p.locator("[role=dialog]").innerText()).includes("すでに見た人が保存したものは消せません"));
  ok("共有の画面に印刷のボタンがない", (await p.locator("[role=dialog]").getByRole("button", { name: /印刷|PDF/ }).count()) === 0);
  await p.reload();
  await p.getByRole("button", { name: "共有" }).click();
  await p.getByTestId("share-state").filter({ hasNotText: "読み込んでいます" }).waitFor();
  ok("開き直すと URL は出ない（出し直せない）", (await p.getByTestId("share-url").count()) === 0 && (await p.getByTestId("share-state").innerText()).includes("期限"));

  // ---- ログインなしで開ける・台本がない ----
  const pageRes = await anon.request.get(url1);
  const html = await pageRes.text();
  ok("ログインなしで開ける", pageRes.status() === 200);
  ok("HTML・画面のデータ（RSC）に台本がない", NOTES.every((n) => !html.includes(n)));
  const h = pageRes.headers();
  ok("Cache-Control: no-store", h["cache-control"]?.includes("no-store"), h["cache-control"]);
  ok("Referrer-Policy: no-referrer", h["referrer-policy"] === "no-referrer");
  ok("noindex（ヘッダーと meta）", h["x-robots-tag"]?.includes("noindex") && /<meta name="robots" content="noindex/.test(html));
  let notesLeak = false;
  for (let n = 1; n <= 5; n++) {
    const r = await anon.request.get(apiOf(url1, n));
    const t = await r.text();
    if (r.status() !== 200 || NOTES.some((x) => t.includes(x)) || JSON.parse(t).notes !== null) notesLeak = true;
  }
  ok("API の返事（5 枚とも）に台本がない", !notesLeak);
  const ap = await anon.newPage();
  const rscBodies = [];
  ap.on("response", async (r) => {
    if (r.request().resourceType() === "fetch" || r.url().includes("_rsc")) rscBodies.push(await r.text().catch(() => ""));
  });
  await ap.goto(url1);
  await ap.waitForSelector("main iframe");
  await ap.keyboard.press("n");
  await ap.waitForTimeout(300);
  ok("共有のページでは N を押しても台本の欄が出ない", (await ap.locator("section[aria-label=台本]").count()) === 0);
  ok("共有のページに発表者ツールのボタンがない", (await ap.getByRole("button", { name: /発表者ツール/ }).count()) === 0);
  ok("共有のページの通信のどこにも台本がない", rscBodies.every((b) => NOTES.every((n) => !b.includes(n))));
  ok("公開用のタイトルは資料名", (await ap.locator("header").innerText()).includes("共有の確かめ"));

  // ---- 無効にする（自分だけに戻す） ----
  await ap.keyboard.press("ArrowRight"); // 2 枚目まで読んでおく
  await ap.waitForTimeout(300);
  await openShare();
  await p.getByRole("button", { name: "自分だけに戻す" }).click();
  await p.getByTestId("share-state").filter({ hasText: "自分だけ" }).waitFor();
  ok("自分だけに戻すと古い URL は 404", (await status(url1)) === 404);
  ok("自分だけに戻すと API も 404", (await status(apiOf(url1))) === 404);
  await ap.keyboard.press("ArrowRight"); // 開いたままの画面で 3 枚目を取ろうとする
  await ap.keyboard.press("ArrowRight");
  await ap.waitForTimeout(500);
  ok("開いたままの画面から次のページは取れない", (await anon.request.get(apiOf(url1, 4))).status() === 404 && (await ap.locator("main iframe").count()) === 0);

  // ---- もう一度リンクにすると、古い URL は生き返らない ----
  const url2 = await makeLink();
  ok("もう一度リンクにすると新しい URL は開ける", (await status(url2)) === 200);
  ok("もう一度リンクにしたあとの古い URL は 404", (await status(url1)) === 404);

  // ---- 失敗したときに、できたと言わない ----
  await openShare();
  await p.route(`**/deck/${id}`, (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await p.getByRole("button", { name: "自分だけに戻す" }).click();
  await p.locator("[role=dialog] [role=alert]").waitFor();
  ok("自分だけに戻せなかったら、リンクがまだ有効だと伝える", (await p.locator("[role=dialog] [role=alert]").innerText()).includes("まだ有効") && (await status(url2)) === 200);
  await p.unroute(`**/deck/${id}`);

  // ---- 作り直す ----
  const url3 = await makeLink();
  ok("作り直したあとの古い URL は 404", (await status(url2)) === 404 && (await status(apiOf(url2))) === 404);
  ok("作り直した URL は開ける", (await status(url3)) === 200);
  const active = await db.execute({ sql: "select count(*) c from share_link where deck_id = ? and revoked_at is null", args: [id] });
  ok("有効なリンクは 1 本だけ", Number(active.rows[0].c) === 1);
  let dbRefused = false;
  try {
    await db.execute({
      sql: "insert into share_link (id, deck_id, token_hash, expires_at, created_at) values (?, ?, ?, ?, ?)",
      args: [crypto.randomUUID(), id, "x".repeat(64), Date.now() + 1e9, Date.now()],
    });
  } catch {
    dbRefused = true;
  }
  ok("同時に作られても有効なのは 1 本（DB が 2 本目を断る）", dbRefused);

  // ---- 期限切れ ----
  await db.execute({ sql: "update share_link set expires_at = ? where deck_id = ? and revoked_at is null", args: [Date.now() - 1000, id] });
  ok("期限切れは 404", (await status(url3)) === 404 && (await status(apiOf(url3))) === 404);
  const url4 = await makeLink();
  ok("期限切れのあと作り直せる", (await status(url4)) === 200);
  const exp = await db.execute({ sql: "select expires_at, created_at from share_link where deck_id = ? and revoked_at is null", args: [id] });
  const days = (Number(exp.rows[0].expires_at) - Number(exp.rows[0].created_at)) / 86400000;
  ok("期限は 30 日", Math.abs(days - 30) < 0.001, String(days));

  // ---- アーカイブ ----
  await p.goto(base);
  await p.locator(`[data-deck-id="${id}"]`).getByRole("button", { name: "アーカイブ" }).click();
  await p.waitForTimeout(800);
  ok("アーカイブすると 404", (await status(url4)) === 404);
  await p.goto(base + "?view=archive");
  await p.locator(`[data-deck-id="${id}"]`).getByRole("button", { name: "戻す" }).click();
  await p.waitForTimeout(800);
  ok("アーカイブから戻しても古いリンクは生き返らない", (await status(url4)) === 404);

  // ---- 404 はどれも同じ ----
  const visible = (html) => html.replaceAll(/<script[\s\S]*?<\/script>/g, "").replaceAll(/<[^>]*>/g, " ");
  const bodies = await Promise.all(
    [url1, url3, base + "s/" + "A".repeat(43), base + "s/short"].map(async (u) => {
      const r = await anon.request.get(u);
      return `${r.status()} ${visible(await r.text())}`;
    }),
  );
  ok("無効・期限切れ・存在しないリンクは同じ 404", new Set(bodies).size === 1 && bodies[0].startsWith("404"));
  const missing = await anon.request.get(url1);
  ok("404 にも no-store・no-referrer・noindex が付く", missing.headers()["cache-control"]?.includes("no-store") && missing.headers()["referrer-policy"] === "no-referrer" && missing.headers()["x-robots-tag"]?.includes("noindex"));
  await ap.goto(url1);
  await ap.getByRole("heading", { name: "見つかりません" }).waitFor();
  ok("無効なリンクを開くと、見つからないと伝える", (await ap.locator("main").innerText()).includes("期限が切れた"));
  const broken = await Promise.all(["s/%E0%A4%A", "s/%"].map((u) => anon.request.get(base + u)));
  const brokenBodies = await Promise.all(broken.map((r) => r.text()));
  ok("壊れた URL は開けず、資料の情報も出ない", broken.every((r) => r.status() >= 400) && brokenBodies.every((t) => !t.includes("共有の確かめ")));
  const apiBodies = await Promise.all(
    [apiOf(url1), apiOf(url3), base + "api/s/" + "A".repeat(43) + "/slides/1"].map(async (u) => {
      const r = await anon.request.get(u);
      return `${r.status()} ${await r.text()}`;
    }),
  );
  ok("API の 404 も同じ", new Set(apiBodies).size === 1 && apiBodies[0].startsWith("404"));

  await browser.close();
  console.log(results.join("\n"));
  if (results.some((x) => x.startsWith("FAIL"))) process.exitCode = 1;
})();
