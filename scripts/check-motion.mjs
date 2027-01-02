// 動きつきスライドの JSON を通しで確かめる：読む→型を選ぶ→作る→編集・発表・書き出し
// 使い方: pnpm drive motion
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
const shots = process.argv[2];
const fixture = fileURLToPath(new URL("../tests/fixtures/sample-motion.json", import.meta.url));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addCookies([{ name: "better-auth.session_token", value: process.env.SESSION_COOKIE, url: base }]);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
const outside = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("request", (r) => /^https?:/.test(r.url()) && !r.url().startsWith(base) && outside.push(r.url()));
const shot = async (name) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const step = (name) => console.log("ok", name);
const dialog = page.getByRole("dialog");
const deckCount = () => page.getByTestId("deck-card").count();

async function bring(theme) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "JSON を取り込む" }).click();
  await page.getByTestId("motion-file").setInputFiles(fixture);
  await page.getByTestId("motion-summary").waitFor();
  await page.getByRole("dialog").getByText(theme, { exact: true }).click();
}

try {
  await page.goto(base, { waitUntil: "networkidle" });
  const before = await deckCount();
  await page.getByRole("button", { name: "JSON を取り込む" }).click();
  await page.getByTestId("motion-file").setInputFiles({ name: "壊れた.json", mimeType: "application/json", buffer: Buffer.from('{"body":"[{') });
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: "JSON として読めません" }).waitFor();
  assert.ok(await dialog.getByRole("button", { name: "作って編集する" }).isDisabled());
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await deckCount(), before);
  step("壊れたファイルは、理由を出して止まり、資料を作らない");

  await bring("minori（日だまり）");
  const summary = await page.getByTestId("motion-summary").textContent();
  assert.match(summary, /スライド 6 枚/);
  assert.match(summary, /動画 1 個、読めない画像 1 個、そのほかの部品 1 個/);
  assert.equal(await dialog.getByLabel("資料の名前").inputValue(), "架空の会社の勉強会");
  await shot("dialog");
  step("枚数と、入れられないものを、作る前に知らせる");

  await dialog.getByRole("button", { name: "作って編集する" }).click();
  await page.waitForURL(/\/edit/);
  await page.getByTestId("stage-overlay").waitFor();
  const id = page.url().match(/deck\/([^/]+)\/edit/)[1];
  const { slides } = await (await ctx.request.get(`${base}/api/canvas/${id}/slides?from=0`)).json();
  assert.equal(slides.length, 6);
  assert.equal(slides[0].notes, "はじめのあいさつ");
  assert.deepEqual(slides[4].els.flatMap((e) => (e.an ? [e.an.k] : [])), ["fade", "type", "hold", "fade", "mark", "move", "ripple"]);
  await shot("editor");
  step("動きと台本を残したまま、編集画面で開く");

  await page.goto(`${base}/deck/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /動き/ }).click();
  for (let i = 1; i <= slides.length; i++) {
    await page.waitForTimeout(300);
    await shot(`slide-${i}`);
    await page.keyboard.press("ArrowRight");
  }
  await page.getByRole("button", { name: "書き出す" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PowerPoint を作る" }).click()]);
  assert.equal(await download.failure(), null);
  if (shots) await download.saveAs(`${shots}/imported.pptx`);
  step("見る画面で開いて、PowerPoint に書き出せる");

  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
  step("外への通信と、画面のエラーがない");
} catch (e) {
  await shot("failed");
  console.error(errors, outside);
  throw e;
} finally {
  await browser.close();
}
