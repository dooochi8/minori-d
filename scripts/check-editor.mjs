// 編集画面を通しで確かめる：作る→部品を動かす・文字を直す・動きを付ける→保存→開き直す→見る画面→競合
// 使い方: pnpm drive editor
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
const shots = process.argv[2];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
await ctx.addCookies([{ name: "better-auth.session_token", value: process.env.SESSION_COOKIE, url: base }]);
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/409|ERR_FAILED/.test(m.text()) && errors.push(m.text()));
const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const step = (name) => console.log("ok", name);
const saved = async () => {
  await page.waitForTimeout(150); // 直しが「保存していない」に変わるのを待つ
  await page.locator('[data-testid="save-state"][data-kind="saved"]').waitFor();
};
const stage = () => page.locator('[data-testid="stage-overlay"]');
const deckJson = async (id) => {
  const head = await (await ctx.request.get(`${base}/api/canvas/${id}`)).json();
  const slides = [];
  for (let from = 0; from !== null; ) {
    const part = await (await ctx.request.get(`${base}/api/canvas/${id}/slides?from=${from}`)).json();
    slides.push(...part.slides);
    from = part.next;
  }
  return { ...head, slides };
};

try {
  await page.goto(base);
  await page.getByRole("button", { name: "新しく作る" }).first().click();
  await page.getByRole("dialog").waitFor();
  await shot("new-deck");
  await page.getByRole("dialog").getByRole("button", { name: "作って編集する" }).click();
  await page.waitForURL(/\/deck\/[^/]+\/edit/);
  const id = /deck\/([^/]+)\/edit/.exec(page.url())[1];
  await stage().waitFor();
  step("作ると、編集画面が開く");

  // スライドを足す
  await page.getByRole("button", { name: "＋ スライド" }).click();
  await shot("layouts");
  await page.getByRole("dialog").getByRole("button", { name: "カード" }).first().click();
  await saved();
  const n = (await deckJson(id)).slides.length;
  assert.ok(n >= 2);
  step("スライドを足して、保存される");

  // 部品を足して、ドラッグで動かす
  await page.getByRole("toolbar").getByRole("button", { name: "四角" }).click();
  await saved();
  const find = async () => {
    const d = await deckJson(id);
    const s = d.slides.find((x) => x.els.some((e) => e.t === "shape" && e.x + e.w / 2 > 0 && e.w === 320 && e.h === 200)) ?? d.slides.at(-1);
    return { slide: s, el: s.els.at(-1), deck: d };
  };
  const before = (await find()).el;
  const box = await stage().boundingBox();
  const k = box.width / 1280;
  const at = (x, y) => [box.x + x * k, box.y + y * k];
  await page.mouse.move(...at(before.x + 30, before.y + 30));
  await page.mouse.down();
  await page.mouse.move(...at(before.x + 90, before.y + 133), { steps: 6 });
  await page.mouse.up();
  await saved();
  const after = (await find()).el;
  assert.ok(Math.abs(after.x - before.x - 60) <= 12 && Math.abs(after.y - before.y - 103) <= 12, `動いた量 ${after.x - before.x},${after.y - before.y}`);
  step("ドラッグで動く");

  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await saved();
  assert.deepEqual([(await find()).el.x, (await find()).el.y], [before.x, before.y]);
  step("元に戻せる");

  // その場で文字を直す
  await page.mouse.dblclick(...at(before.x + 160, before.y + 100));
  const inline = stage().locator("textarea");
  await inline.fill("その場で直した <b>文字</b>");
  await page.keyboard.press("Escape");
  await saved();
  assert.equal((await find()).el.s, "その場で直した <b>文字</b>");
  step("その場で文字を直せる");
  await shot("editor");

  // コピーして貼る
  await page.mouse.click(...at(before.x + 20, before.y + 20));
  const count = (await find()).slide.els.length;
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await saved();
  assert.equal((await find()).slide.els.length, count + 1);
  await page.keyboard.press("Delete");
  await saved();
  assert.equal((await find()).slide.els.length, count);
  step("コピー・貼り付け・削除");

  // 動き
  await page.getByRole("tab", { name: "動き" }).click();
  await page.getByRole("button", { name: "流れるように" }).click();
  await page.waitForTimeout(900);
  await shot("motion");
  await saved();
  assert.ok((await find()).slide.els.filter((e) => e.an).length > 2);
  step("おまかせで動きが付く");

  // 動きの例：部品を選ぶ前から動いて見え、止められる。選ぶと、その部品に付く
  const samples = page.getByTestId("motion-kinds");
  const running = () =>
    samples.evaluate((el) => [...el.querySelectorAll("span")].flatMap((x) => x.shadowRoot?.firstElementChild?.getAnimations({ subtree: true }) ?? []).length);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await samples.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  assert.ok((await running()) > 0, "例が動いていない");
  assert.ok(await samples.getByRole("button").first().isDisabled());
  const shelves = page.getByRole("group", { name: "動きの種類" }).getByRole("button");
  const names = new Set();
  for (const shelf of await shelves.all()) {
    await shelf.click();
    await page.waitForTimeout(900);
    await shot(`motion-${await shelf.innerText()}`);
    for (const name of await samples.getByRole("button").evaluateAll((list) => list.map((x) => x.innerText.split("\n")[0]))) names.add(name);
  }
  assert.equal(names.size, 28);
  await page.getByLabel("例を動かす").uncheck();
  assert.equal(await running(), 0);
  await page.getByLabel("例を動かす").check();
  await page.waitForTimeout(300);
  assert.ok((await running()) > 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByText("「動きを減らす」設定なので").waitFor();
  assert.equal(await running(), 0);
  await page.emulateMedia({ reducedMotion: null });
  await page.getByLabel("例を動かす").waitFor();
  await samples.evaluate((el) => (el.closest("section").parentElement.scrollTop = 0));
  await page.setViewportSize({ width: 1440, height: 320 });
  await page.waitForTimeout(400);
  assert.equal(await running(), 0, "見えていない例が動いている");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction((w) => Math.abs(document.querySelector('[data-testid="stage-overlay"]').getBoundingClientRect().width - w) < 1, box.width);
  step("28 種類の動きを、動く例で見られて、止められる。見えない例と「動きを減らす」では動かない");

  await page.mouse.click(...at(before.x + 20, before.y + 20));
  await page.getByRole("button", { name: "おすすめ" }).click();
  await samples.getByRole("button", { name: /^ポップイン/ }).focus();
  await page.keyboard.press("Enter");
  await saved();
  assert.equal((await find()).el.an.k, "pop");
  await page.getByText("いまは「ポップイン」です").waitFor();
  await page.waitForTimeout(900);
  await samples.scrollIntoViewIfNeeded();
  await shot("motion-selected");
  step("キーボードで例を選ぶと、選んだ部品にその動きが付く");

  // 型を替える
  await page.getByRole("tab", { name: "型" }).click();
  await page.getByRole("button", { name: /シンプル/ }).click();
  await saved();
  assert.equal((await deckJson(id)).theme.colors.accent, "#24556B");
  await shot("theme");
  step("型を替えると、色が替わる");

  // グラフの値は、行を消しても元に戻しても、名前とずれない
  await page.getByRole("button", { name: "＋ スライド" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "棒グラフ" }).click();
  await stage().locator("[data-el]").last().click();
  await page.getByRole("tab", { name: "部品" }).click();
  const values = async () => page.getByLabel(/^\d+ 番目の値$/).evaluateAll((list) => list.map((x) => x.value));
  assert.deepEqual(await values(), ["20", "35", "48", "62"]);
  await page.getByLabel("1 番目を消す").click();
  assert.deepEqual(await values(), ["35", "48", "62"]);
  await page.getByRole("button", { name: "元に戻す" }).click();
  assert.deepEqual(await values(), ["20", "35", "48", "62"]);
  await saved();
  step("グラフの値が、名前とずれない");

  // 通信が切れたとき：知らせて、つながったら続きから保存できる。返事だけが届かなくても、ほかの画面の直しと取り違えない
  const failed = page.locator('[data-testid="save-state"][data-kind="failed"]');
  await page.route(`**/api/canvas/${id}`, (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  await page.getByLabel("資料の名前").fill("切れている間の名前");
  await failed.waitFor();
  await page.getByRole("button", { name: "元に戻す" }).click();
  await page.unroute(`**/api/canvas/${id}`);
  await saved();
  assert.notEqual((await deckJson(id)).title, "切れている間の名前");
  await page.route(`**/api/canvas/${id}`, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByLabel("資料の名前").fill("返事が届かない名前");
  await failed.waitFor();
  await page.unroute(`**/api/canvas/${id}`);
  await failed.getByRole("button", { name: "もう一度" }).click();
  await saved();
  assert.equal((await deckJson(id)).title, "返事が届かない名前");
  step("保存に失敗しても、続きから保存できる");

  // 台本と名前
  await page.getByLabel("台本").fill("ここで間をとる");
  await page.getByLabel("資料の名前").fill("確かめ用の資料");
  await saved();
  await page.reload();
  await stage().waitFor();
  assert.equal(await page.getByLabel("資料の名前").inputValue(), "確かめ用の資料");
  assert.ok((await deckJson(id)).slides.some((s) => s.notes === "ここで間をとる"));
  step("開き直しても残っている");

  // ほかの画面での直しとぶつかったとき
  const other = await deckJson(id);
  const res = await ctx.request.put(`${base}/api/canvas/${id}`, { data: { rev: other.rev, title: "ほかの画面で直した", slides: [] }, headers: { origin: base } });
  assert.equal(res.status(), 200);
  await page.getByLabel("資料の名前").fill("こちらでも直した");
  await page.locator('[data-testid="save-state"][data-kind="conflict"]').waitFor();
  assert.equal((await deckJson(id)).title, "ほかの画面で直した");
  step("ぶつかったときは、上書きしない");
  await page.getByRole("button", { name: "別の資料に残す" }).click();
  await page.waitForURL((u) => /\/edit/.test(u.pathname) && !u.pathname.includes(id));
  await stage().waitFor();
  assert.equal(await page.getByLabel("資料の名前").inputValue().then((t) => t.includes("こちらでも直した")), true);
  step("別の資料に残せる");

  // 見る画面
  await page.getByRole("link", { name: "見る・発表する" }).click();
  await page.waitForURL(/\/deck\/[^/]+(#\d+)?$/);
  const frame = page.frameLocator("main iframe").first();
  await frame.locator(".cv").first().waitFor();
  await page.waitForTimeout(600);
  await shot("viewer");
  step("見る画面に出る");

  // 共有のページは、ログインなしで見られて、台本は出ない
  await page.getByRole("button", { name: "共有", exact: true }).click();
  await page.getByRole("button", { name: "リンクを作る（30 日）" }).click();
  const url = await page.getByTestId("share-url").inputValue();
  const anon = await browser.newContext();
  const guest = await anon.newPage();
  await guest.goto(url);
  await guest.frameLocator("main iframe").first().locator(".cv").waitFor();
  const token = url.split("/").pop();
  for (let i = 1; i <= n; i++) {
    const text = await (await anon.request.get(`${base}/api/s/${token}/slides/${i}`)).text();
    assert.ok(text.includes("class") && !text.includes("ここで間をとる"));
  }
  assert.ok(!(await guest.content()).includes("ここで間をとる"));
  assert.equal((await anon.request.get(`${base}/api/canvas/${id}`)).status(), 401);
  await anon.close();
  step("共有のページに、台本は出ない");
  await page.goto(base);
  await page.waitForTimeout(800);
  await shot("library");

  assert.deepEqual(errors, []);
  console.log("すべて通りました");
} catch (e) {
  if (shots) await page.screenshot({ path: `${shots}/fail.png` });
  console.log("画面のエラー:", errors);
  throw e;
} finally {
  await browser.close();
}
