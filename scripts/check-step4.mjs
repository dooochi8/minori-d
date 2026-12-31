// Step 4 の確かめ方（要件定義 4-2）を試す。取り込み・保存・一覧・アーカイブ・ページ単位の読み出し。
// 使い方: npm run build && npm start のあと、
//   BASE_URL=http://localhost:3000/ node --env-file=.env.local scripts/check-step4.mjs
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { allowedEmails, db, sessionFor } from "./session.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const base = process.env.BASE_URL || "http://localhost:3000/";
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
const MiB = 1024 * 1024;

const page = (body, attrs = "") => `<section class="dd-page"${attrs}>${body}</section>`;
const deckOf = (n, f = (i) => `<h2>ページ ${i}</h2>`) => Array.from({ length: n }, (_, i) => page(f(i + 1))).join("\n");
const fill = (bytes) => "あ".repeat(Math.floor(bytes / 3)) + "a".repeat(bytes % 3);
const counts = async (uid) => {
  const d = await db.execute({ sql: "select count(*) c from deck where owner_id = ?", args: [uid] });
  const s = await db.execute({ sql: "select count(*) c from slide s join deck d on d.id = s.deck_id where d.owner_id = ?", args: [uid] });
  return `${d.rows[0].c}/${s.rows[0].c}`;
};

(async () => {
  const [allowed] = allowedEmails;
  const me = await sessionFor(allowed);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: "better-auth.session_token", value: me.cookie, url: base }]);
  const api = ctx.request;
  const post = (html, title) => api.post(base + "api/decks", { data: { html, title } });

  // ---- 上限 ----
  const before = await counts(me.uid);
  let r = await post("   ");
  ok("0 枚は断る", r.status() === 422, String(r.status()));
  r = await post(deckOf(20));
  ok("20 枚ちょうどは取り込める", r.status() === 201);
  r = await post(deckOf(19));
  ok("上限の直前（19 枚）は取り込める", r.status() === 201);
  r = await post(deckOf(21));
  ok("21 枚は断る", r.status() === 422 && JSON.stringify(await r.json()).includes("20 枚を超えている"));
  const shell = page("<p></p>");
  const exact = page(`<p>${fill(MiB - Buffer.byteLength(shell))}</p>`);
  r = await post(exact);
  ok("1 MiB ちょうど（日本語の UTF-8）は取り込める", r.status() === 201, String(r.status()));
  const almost = page(`<p>${fill(MiB - Buffer.byteLength(shell) - 1)}</p>`);
  r = await post(almost);
  ok("1 MiB の直前は取り込める", r.status() === 201);
  const over = page(`<p>${fill(MiB - Buffer.byteLength(shell) + 1)}</p>`);
  r = await post(over);
  ok("1 MiB を 1 バイト超えると断る", r.status() === 422 || r.status() === 413, String(r.status()));
  const huge = page(`<p>${"a".repeat(3 * MiB)}</p>`);
  r = await post(huge);
  ok("大きすぎる送信は中を読まずに断る（413）", r.status() === 413, String(r.status()));

  // ---- 危険な HTML が途中のページに ----
  const mid = before;
  const n0 = await counts(me.uid);
  const dangerous = [page("<h2>1</h2>"), page("<h2>2</h2>"), page("<h2>3</h2><script>alert(1)</script>"), page("<h2>4</h2>"), page('<h2>5</h2><img src="https://example.com/x.png">')].join("\n");
  r = await post(dangerous);
  const body = await r.json();
  ok("途中のページに危険な HTML があれば断る", r.status() === 422, String(r.status()));
  ok("理由は「3 ページ目：タグ script」の形", body.errors.some((e) => e === "3 ページ目：タグ script は使えない"), JSON.stringify(body.errors));
  ok("5 ページ目の理由も返す", body.errors.some((e) => e.startsWith("5 ページ目：")));
  ok("断ったときは何も残らない（資料もスライドも）", (await counts(me.uid)) === n0, `${n0} → ${await counts(me.uid)}`);
  void mid;

  // ---- 不正サンプルを 1 つずつ別のファイルにしても断られる ----
  const invalid = readFileSync("samples/invalid.html", "utf8").split(/(?=<section class="dd-page" data-title="断る例)/).filter((s) => s.trim());
  let allRejected = true;
  for (const [i, html] of invalid.entries()) {
    const res = await post(html);
    const j = await res.json();
    if (res.status() !== 422 || !j.errors?.[0]?.startsWith("1 ページ目：")) {
      allRejected = false;
      results.push(`FAIL   断る例 ${i + 1}: ${res.status()} ${JSON.stringify(j)}`);
    }
  }
  ok(`不正サンプル ${invalid.length} 例が、1 つずつ別のファイルでもそれぞれ断られる`, allRejected);
  ok("不正サンプルを送っても何も残らない", (await counts(me.uid)) === n0);
  for (const f of ["invalid-toplevel-text.html", "invalid-toplevel-element.html", "invalid-empty.html"]) {
    const res = await post(readFileSync(`samples/${f}`, "utf8"));
    ok(`${f} は断る`, res.status() === 422);
  }

  // ---- 画面から取り込む（日本語の台本・資料名の既定値） ----
  const p = await ctx.newPage();
  const external = [];
  p.on("request", (req) => {
    const u = req.url();
    if (!u.startsWith(new URL(base).origin) && !u.startsWith("data:") && !u.startsWith("about:")) external.push(u);
  });
  const slideRequests = [];
  // 一覧の見本（?notes=0）は、資料を開いたときの読み込みとは別なので数えない
  p.on("request", (req) => /\/slides\/\d+$/.test(req.url()) && slideRequests.push(req.url()));
  await p.goto(base);
  await p.getByRole("button", { name: "HTML を取り込む" }).click();
  await p.getByTestId("import-html").fill(dangerous);
  await p.getByRole("button", { name: "取り込む", exact: true }).click();
  await p.getByTestId("import-errors").waitFor();
  ok("画面でも理由が出る", (await p.getByTestId("import-errors").innerText()).includes("3 ページ目：タグ script は使えない"));
  // やり直し：正しいサンプルをファイルで選び直す
  await p.getByTestId("import-file").setInputFiles("samples/valid.html");
  await p.waitForTimeout(200);
  await p.getByRole("button", { name: "取り込む", exact: true }).click();
  await p.waitForURL(/\/deck\/\d{8}-[a-z0-9]{4}$/);
  const deckId = new URL(p.url()).pathname.split("/").pop();
  ok("やり直すと取り込めて、資料のページ（/deck/[id]）に移る", !!deckId, p.url());
  await p.waitForSelector("main iframe:visible");
  ok("資料名の既定値は 1 枚目の目次の名前", (await p.locator("header:visible").innerText()).includes("minori space とは"));
  await p.keyboard.press("n");
  const notes = await p.locator("section[aria-label=台本]").innerText();
  ok("日本語の台本が崩れない（改行も）", notes.includes("こんにちは。今日は minori space") && notes.split("\n").length === 2, JSON.stringify(notes));
  await p.waitForTimeout(500);
  ok("開いたときはページ単位で取る（1 枚目と 2 枚目だけ）", slideRequests.length <= 2 && slideRequests.every((u) => /\/slides\/[12]$/.test(u)), JSON.stringify(slideRequests));
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(500);
  const imgOk = await (await (await p.locator("main iframe:visible").elementHandle()).contentFrame()).evaluate(() => document.querySelector("img")?.naturalWidth);
  ok("取り込んだ資料の画像が出る", imgOk === 320, String(imgOk));
  await p.reload();
  await p.waitForSelector("main iframe:visible");
  ok("再読み込みしても同じページ", (await p.getByTestId("page-num").innerText()) === "3 / 5");
  ok("スライドの中身が原因の外への通信は 0 件", external.length === 0, JSON.stringify(external));
  const html = await (await api.get(base + `deck/${deckId}`)).text();
  ok("資料のページの HTML に全ページの本文を入れない", !html.includes("最後のページです") && !html.includes("表と浮き出し</p>"));

  // ---- 一覧とアーカイブ ----
  await p.goto(base);
  const card = p.locator(`[data-deck-id="${deckId}"]`);
  ok("一覧にカード（タイトル・枚数・更新日）", /minori space とは[\s\S]*5 枚 · 更新 \d{4}\/\d{2}\/\d{2}/.test(await card.innerText()), await card.innerText());
  await card.getByRole("button", { name: "アーカイブ" }).click();
  await p.waitForTimeout(800);
  ok("アーカイブで一覧から外れる", (await p.locator(`[data-deck-id="${deckId}"]`).count()) === 0);
  await p.goto(base + "?view=archive");
  await p.locator(`[data-deck-id="${deckId}"]`).getByRole("button", { name: "戻す" }).click();
  await p.waitForTimeout(800);
  await p.goto(base);
  ok("アーカイブから戻すと一覧に出る", (await p.locator(`[data-deck-id="${deckId}"]`).count()) === 1);

  // ---- ファイルの選び直し・戻る・読み込みの失敗 ----
  const file = join(mkdtempSync(join(tmpdir(), "minori-import-")), "deck.html");
  const choose = async (content) => {
    writeFileSync(file, content);
    await p.getByTestId("import-file").setInputFiles(file);
    await p.waitForTimeout(200);
  };
  const typed = () => p.getByTestId("import-html").inputValue();
  await p.getByRole("button", { name: "HTML を取り込む" }).click();
  await choose(page("<script>x</script>"));
  await choose(page("<h1>直したあと</h1>"));
  ok("直した同じファイルを選び直すと、新しい中身になる", (await typed()).includes("直したあと"));
  await choose(page(`<p>${"a".repeat(MiB)}</p>`));
  ok("大きすぎるファイルを選ぶと、前に選んだ中身は残らない", (await typed()) === "" && (await p.getByTestId("import-errors").innerText()).includes("1 MiB"));
  await choose(Buffer.concat([Buffer.from('<section class="dd-page"><h1>'), Buffer.from([0x93, 0xfa, 0x96, 0x7b]), Buffer.from("</h1></section>")]));
  ok("UTF-8 でないファイルは断る", (await typed()) === "" && (await p.getByTestId("import-errors").innerText()).includes("UTF-8"));
  await choose(page("<h1>戻って確かめる</h1>") + page("<h2>二枚目</h2>") + page("<h2>三枚目</h2>"));
  await p.getByRole("button", { name: "取り込む", exact: true }).click();
  await p.waitForURL(/\/deck\/\d{8}-[a-z0-9]{4}$/);
  const newId = new URL(p.url()).pathname.split("/").pop();
  await p.waitForSelector("main iframe:visible");
  await p.goBack();
  await p.locator(`[data-deck-id="${newId}"]`).waitFor({ timeout: 5000 }).catch(() => {});
  ok("ブラウザの「戻る」で戻った一覧に、いま取り込んだ資料が出る", (await p.locator(`[data-deck-id="${newId}"]`).count()) === 1);
  await p.goto(base + `deck/${newId}`);
  await p.waitForSelector("main iframe:visible");
  await p.route("**/slides/3*", (route) => route.abort());
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.getByText("このスライドを読み込めませんでした").waitFor();
  await p.unroute("**/slides/3*");
  await p.getByRole("button", { name: "もう一度" }).click();
  await p.waitForSelector("main iframe:visible");
  ok("本文の取得に失敗したら知らせ、「もう一度」で読み直せる", (await p.getByText("このスライドを読み込めませんでした").count()) === 0);
  const quoted = (n) => '<p class="dd-num">1</p>\r\n'.repeat(n);
  const nearLimit = page(quoted(Math.floor((MiB - 40) / Buffer.byteLength(quoted(1)))));
  const near = await post(nearLimit);
  ok("引用符と改行の多い 1 MiB 以下の HTML も取り込める", near.status() === 201, `${near.status()} ${Buffer.byteLength(JSON.stringify(nearLimit))} バイト`);

  // ---- ログインなし・ほかの人 ----
  const anon = await browser.newContext();
  const a = anon.request;
  ok("ログインなしで取り込みの API は 401", (await a.post(base + "api/decks", { data: { html: deckOf(1) } })).status() === 401);
  ok("ログインなしでスライドの API は 401", (await a.get(base + `api/decks/${deckId}/slides/1`)).status() === 401);
  const anonPage = await anon.newPage();
  await anonPage.goto(base + `deck/${deckId}`);
  ok("ログインなしで資料のページはログイン画面へ", new URL(anonPage.url()).pathname === "/login");
  const anonHtml = await (await a.get(base + `deck/${deckId}`, { maxRedirects: 0 })).text();
  ok("ログインなしの返事に資料名が入らない", !anonHtml.includes("minori space とは"));
  await anon.close();

  // 許可リストにいても持ち主でない人（ALLOWED_EMAILS の 2 つ目があれば）
  const second = allowedEmails[1];
  if (second) {
    const other = await sessionFor(second);
    const oc = await browser.newContext();
    await oc.addCookies([{ name: "better-auth.session_token", value: other.cookie, url: base }]);
    ok("ほかの人はスライドの API で 404", (await oc.request.get(base + `api/decks/${deckId}/slides/1`)).status() === 404);
    ok("ほかの人は資料のページで 404", (await oc.request.get(base + `deck/${deckId}`)).status() === 404 || !(await (await oc.request.get(base + `deck/${deckId}`)).text()).includes("minori space とは"));
    const op = await oc.newPage();
    await op.goto(base);
    ok("ほかの人の一覧には出ない", (await op.locator(`[data-deck-id="${deckId}"]`).count()) === 0);
    await oc.close();
  } else {
    results.push("SKIP ほかの人の確認（ALLOWED_EMAILS に 2 つ目のメールがない）");
  }

  await browser.close();
  console.log(results.join("\n"));
  if (results.some((x) => x.startsWith("FAIL"))) process.exitCode = 1;
})();
