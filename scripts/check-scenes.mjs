// 動きの見本を通しで確かめる：見本の資料を作る→場面を足す→発表の画面で動く→動きを減らす設定でも読める→PowerPoint に書き出す
// 使い方: pnpm drive scenes
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL;
const shots = process.argv[2];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
await ctx.addCookies([{ name: "better-auth.session_token", value: process.env.SESSION_COOKIE, url: base }]);
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
const step = (name) => console.log("ok", name);
const moving = (locator) => locator.evaluate((el) => [...el.querySelectorAll("span")].flatMap((x) => x.shadowRoot?.firstElementChild?.getAnimations({ subtree: true }) ?? []).length);

try {
  await page.goto(base);
  await page.getByRole("button", { name: "新しく作る" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "動きの見本" }).click();
  await dialog.getByText("動きのある場面が全部入ります").waitFor();
  await shot("new-deck");
  await dialog.getByRole("button", { name: "作って編集する" }).click();
  await page.waitForURL(/\/deck\/[^/]+\/edit/);
  const id = /deck\/([^/]+)\/edit/.exec(page.url())[1];
  await page.getByTestId("stage-overlay").waitFor();
  const slides = async () => {
    const all = [];
    for (let from = 0; from !== null; ) {
      const part = await (await ctx.request.get(`${base}/api/canvas/${id}/slides?from=${from}`)).json();
      all.push(...part.slides);
      from = part.next;
    }
    return all;
  };
  const first = (await slides()).length;
  assert.ok(first > 5);
  step("動きの見本の資料を作れる");

  await page.getByRole("button", { name: "＋ スライド" }).click();
  const scene = dialog.getByRole("button", { name: /^画面の操作/ });
  await scene.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2600);
  await shot("layouts");
  assert.ok((await moving(scene)) > 0, "場面の例が動いていない");
  const still = dialog.getByRole("button", { name: /^表紙/ });
  await page.mouse.move(5, 5);
  await still.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  assert.equal(await moving(still), 0);
  await still.hover();
  await page.waitForTimeout(200);
  assert.ok((await moving(still)) > 0, "指した例が動いていない");
  await page.mouse.move(5, 5);
  await dialog.getByLabel("例を動かす").uncheck();
  await scene.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  assert.equal(await moving(scene), 0);
  await scene.focus();
  await page.waitForTimeout(200);
  assert.ok((await moving(scene)) > 0, "キーボードで選んだ例が動いていない");
  step("ひな形を選ぶ前に、動きを見られて、止められる");
  await scene.click();
  await page.locator('[data-testid="save-state"][data-kind="saved"]').waitFor();
  await page.waitForTimeout(1500);
  await page.locator('[data-testid="save-state"][data-kind="saved"]').waitFor();
  const made = await slides();
  assert.equal(made.length, first + 1);
  assert.ok(made[1].els.some((e) => e.an?.k === "ripple"));
  step("場面を足すと、組んだ動きのまま入る");

  await page.goto(`${base}/deck/${id}#3`);
  const frame = page.frameLocator("main iframe").first();
  await frame.locator(".cv").waitFor();
  await page.waitForTimeout(4000);
  await shot("viewer-middle");
  await page.waitForTimeout(4000);
  await shot("viewer-end");
  step("見る画面で動く");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await frame.locator(".cv").waitFor();
  const hidden = await frame.locator(".cv").evaluate((el) =>
    [...el.querySelectorAll(".m")].filter((m) => m.textContent.trim() && Number(getComputedStyle(m).opacity) < 1).length);
  assert.equal(hidden, 0);
  await page.waitForTimeout(300);
  await shot("viewer-reduced");
  await page.emulateMedia({ reducedMotion: null });
  step("「動きを減らす」でも、文字が全部読める");

  await page.getByRole("button", { name: "書き出す" }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PowerPoint を作る" }).click()]);
  await file.saveAs(`${shots}/scenes.pptx`);
  const files = unzipSync(new Uint8Array(readFileSync(`${shots}/scenes.pptx`)));
  const sheets = Object.keys(files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p));
  assert.equal(sheets.length, first + 1);
  assert.ok(sheets.every((p) => strFromU8(files[p]).includes("<p:timing>")));
  step("PowerPoint に、動きつきで書き出せる");

  assert.deepEqual(errors, []);
} catch (e) {
  await shot("fail");
  console.log("画面のエラー:", errors);
  throw e;
} finally {
  await browser.close();
}
