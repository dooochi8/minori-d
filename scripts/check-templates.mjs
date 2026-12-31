// 会社の型を通しで確かめる：PowerPoint・PDF を読む→直す→保存→その型で作る→消す
// 使い方: サーバーを動かして、SESSION_COOKIE=$(node --env-file=.env.local scripts/dev-session.mjs) node scripts/check-templates.mjs [スクショを置く場所]
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
const shots = process.argv[2];
const fixture = (name) => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addCookies([{ name: "better-auth.session_token", value: process.env.SESSION_COOKIE, url: base }]);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
// 読み込んだファイルそのものが、外へ送られていないか
const sent = [];
page.on("request", (r) => r.method() !== "GET" && sent.push({ url: r.url(), body: r.postData() ?? "" }));
const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${name}.png` });
};
const step = (name) => console.log("ok", name);
const templates = async () => (await (await ctx.request.get(`${base}/api/templates`)).json()).templates;
const mark = `確かめ用 ${Date.now()}`;

try {
  // 画面が動き出す前にファイルを渡すと、受け取られない
  await page.goto(`${base}/templates`, { waitUntil: "networkidle" });
  await shot("templates");
  for (const [kind, file] of [["PowerPoint", "sample-brand.pptx"], ["PDF", "sample-brand.pdf"]]) {
    await page.getByTestId("brand-file").setInputFiles(fixture(file));
    await page.getByTestId("theme-preview").waitFor();
    sent.length = 0;
    for (const [tab, name] of [["表紙", "cover"], ["章の扉", "section"], ["中のページ", "content"]]) {
      await page.getByRole("tab", { name: tab }).click();
      await shot(`${file.split(".")[1]}-${name}`);
    }
    await page.getByLabel("型の名前").fill(`${mark} ${kind}`);
    await page.getByRole("button", { name: "型を保存" }).click();
    await page.getByRole("heading", { name: `${mark} ${kind}` }).waitFor();
    const t = (await templates()).find((x) => x.name === `${mark} ${kind}`);
    assert.ok(t);
    const { theme } = await (await ctx.request.get(`${base}/api/templates/${t.id}`)).json();
    console.log(kind, JSON.stringify(theme, (k, v) => (typeof v === "string" && v.startsWith("data:") ? `画像 ${v.length}` : v)));
    assert.ok(sent.every((r) => r.url.startsWith(base) && !r.body.includes("中期計画")));
    step(`${kind} から型を作れる`);
  }
  await shot("templates-after");

  // その型で作る
  const made = (await templates()).find((x) => x.name === `${mark} PowerPoint`);
  await page.locator(`[data-template-id="${made.id}"]`).getByRole("button", { name: "この型で作る" }).click();
  await page.getByRole("dialog").getByLabel("資料の名前").fill("会社の型で作った資料");
  await page.getByRole("dialog").getByRole("button", { name: "提案" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "作って編集する" }).click();
  await page.waitForURL(/\/edit/);
  await page.getByTestId("stage-overlay").waitFor();
  await page.getByRole("button", { name: /^4\. / }).click();
  await shot("made-with-template");
  step("その型で資料を作れる");

  await page.goto(`${base}/templates`, { waitUntil: "networkidle" });
  for (const t of (await templates()).filter((x) => x.name.startsWith(mark))) {
    const card = page.locator(`[data-template-id="${t.id}"]`);
    await card.getByRole("button", { name: "消す" }).click();
    await card.getByRole("button", { name: "消す", exact: true }).click();
    await card.waitFor({ state: "detached" });
  }
  step("型を消せる");

  await page.getByTestId("brand-file").setInputFiles({ name: "x.pptx", mimeType: "application/octet-stream", buffer: Buffer.from("これは違うファイル") });
  await page.getByRole("alert").filter({ hasText: "読めませんでした" }).waitFor();
  step("違うファイルは断る");
  assert.deepEqual(errors, []);
  console.log("すべて通りました");
} catch (e) {
  if (shots) await page.screenshot({ path: `${shots}/fail.png` });
  console.log("画面のエラー:", errors);
  throw e;
} finally {
  await browser.close();
}
