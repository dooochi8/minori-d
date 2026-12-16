// Step 2 の確かめ方（要件定義 4-2）をブラウザで試すスクリプト。
// 使い方: npm run build && npm start のあと、SESSION_COOKIE=$(node --env-file=.env.local scripts/dev-session.mjs) BASE_URL=http://localhost:3000/deck/sample node scripts/check-step2.cjs
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://localhost:3000/';
const shots = process.env.SHOTS_DIR || '/tmp/minori-shots';
require('fs').mkdirSync(shots, { recursive: true });
// Step 3 からはログインが要る。SESSION_COOKIE（scripts/dev-session.mjs で作る）を付けて開く
async function newCtx(browser, opts) {
  const ctx = await browser.newContext(opts);
  if (process.env.SESSION_COOKIE) {
    await ctx.addCookies([{ name: 'better-auth.session_token', value: process.env.SESSION_COOKIE, url: new URL(base).origin }]);
  }
  return ctx;
}
const results = [];
const ok = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function frameOf(page, sel) {
  const h = await page.locator(sel).first().elementHandle();
  return h.contentFrame();
}
// 浮き出し要素の今の opacity
async function opacities(page, sel) {
  const f = await frameOf(page, sel);
  return f.evaluate(() => [...document.querySelectorAll('.dd-in')].map((e) => Number(getComputedStyle(e).opacity)));
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await newCtx(browser, { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  const pageNum = () => page.getByTestId('page-num').innerText();

  // ---- 浮き出し ----
  await page.goto(base + '#4');
  await page.waitForSelector('main iframe');
  await wait(80);
  const early = await opacities(page, 'main iframe');
  await wait(2200);
  const late = await opacities(page, 'main iframe');
  ok('浮き出し：開いた直後は見えていない要素がある', early.some((o) => o < 0.5), JSON.stringify(early));
  ok('浮き出し：時間がたつと全部見える', late.every((o) => o === 1), JSON.stringify(late));
  await page.keyboard.press('ArrowRight');
  await wait(300);
  await page.keyboard.press('ArrowLeft');
  await wait(80);
  const again = await opacities(page, 'main iframe');
  ok('浮き出し：同じページに戻るともう一度出る', again.some((o) => o < 0.5), JSON.stringify(again));

  // ---- A で切る・覚える ----
  await page.keyboard.press('a');
  await wait(150);
  const off = await opacities(page, 'main iframe');
  ok('A：切ると最初から全部見える', off.every((o) => o === 1), JSON.stringify(off));
  ok('A：localStorage に覚える', (await page.evaluate(() => localStorage.getItem('minori:animations'))) === 'off');
  await page.reload();
  await page.waitForSelector('main iframe');
  await wait(80);
  const offAfter = await opacities(page, 'main iframe');
  ok('A：再読み込みしても切ったまま', offAfter.every((o) => o === 1), JSON.stringify(offAfter));
  await page.keyboard.press('a');
  await wait(100);
  ok('A：もう一度押すと戻る', (await page.evaluate(() => localStorage.getItem('minori:animations'))) === 'on');

  // ---- F で全画面・Esc ----
  await page.keyboard.press('f');
  await wait(500);
  const fsOn = await page.evaluate(() => !!document.fullscreenElement && document.fullscreenElement.dataset.testid);
  ok('F：全画面になる', fsOn === 'stage-wrap', String(fsOn));
  await page.screenshot({ path: `${shots}/step2-fullscreen.png` });
  await page.keyboard.press('ArrowRight');
  await wait(150);
  ok('全画面でも → が効く', (await pageNum()) === '5 / 5');
  await page.evaluate(() => document.exitFullscreen()); // Esc はブラウザが処理する（ヘッドレスでは exitFullscreen で代える）
  await wait(400);
  ok('Esc（exitFullscreen）で戻る', await page.evaluate(() => !document.fullscreenElement));

  // ---- P：投影用の画面と発表者ツール ----
  await page.goto(base + '#2');
  await page.waitForSelector('main iframe');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.keyboard.press('p')]);
  await popup.waitForSelector('[data-testid=projector] iframe');
  await wait(400);
  ok('P：投影用の画面が開く', popup.url().includes('/present?deck=sample&session='), popup.url());
  ok('投影：開いた直後にいまのページ（2）', (await popup.getByTestId('projector').getAttribute('data-page')) === '2');
  const projText = await popup.locator('body').innerText();
  ok('投影：台本も操作の部品も出ない', (await popup.locator('button').count()) === 0 && !projText.includes('台本'), JSON.stringify(projText.slice(0, 80)));
  ok('発表者ツール：台本（2 枚目はなし）', (await page.getByTestId('presenter-notes').innerText()) === '台本はありません');
  ok('発表者ツール：経過時間', /^\d\d:\d\d$/.test(await page.getByTestId('elapsed').innerText()));
  await page.screenshot({ path: `${shots}/step2-presenter.png` });
  await popup.screenshot({ path: `${shots}/step2-projector.png` });

  // 手元で送る → 投影がそろう
  await page.keyboard.press('ArrowRight');
  await wait(300);
  ok('手元で → すると投影も 3', (await popup.getByTestId('projector').getAttribute('data-page')) === '3');
  // 投影で送る → 手元がそろう
  await popup.keyboard.press('ArrowRight');
  await wait(300);
  ok('投影で → すると手元も 4', (await pageNum()) === '4 / 5');
  ok('発表者ツール：4 枚目の台本', (await page.getByTestId('presenter-notes').innerText()).includes('表と'));
  await page.keyboard.press('ArrowRight');
  await wait(300);
  ok('最後のページでは「最後のスライドです」', await page.getByTestId('last-slide').isVisible());

  // 経過時間を 0 に戻す
  await wait(2100);
  const before = await page.getByTestId('elapsed').innerText();
  await page.getByRole('button', { name: '0 に戻す' }).click();
  await wait(100);
  ok('経過時間を 0 に戻す', before !== '00:00' && (await page.getByTestId('elapsed').innerText()) === '00:00', before);

  // 別の発表のタブは動かない
  const other = await ctx.newPage();
  await other.goto(new URL('/present?deck=sample&session=other-session#1', base).href);
  await other.waitForSelector('[data-testid=projector] iframe');
  const viewerTab = await ctx.newPage();
  await viewerTab.goto(base + '#1');
  await viewerTab.waitForSelector('main iframe');
  await page.keyboard.press('ArrowLeft');
  await wait(300);
  ok('別の発表の投影タブは動かない', (await other.getByTestId('projector').getAttribute('data-page')) === '1');
  ok('ほかのビューアのタブは動かない', (await viewerTab.getByTestId('page-num').innerText()) === '1 / 5');
  ok('同じ発表の投影は 4 にそろう', (await popup.getByTestId('projector').getAttribute('data-page')) === '4');

  // 投影を閉じて開き直す → いまのページに合わせる
  await popup.close();
  await page.keyboard.press('ArrowLeft');
  await wait(100);
  const [popup2] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('button', { name: '投影用の画面を開き直す' }).click()]);
  await popup2.waitForSelector('[data-testid=projector] iframe');
  await wait(400);
  ok('開き直した投影もいまのページ（3）', (await popup2.getByTestId('projector').getAttribute('data-page')) === '3');

  // 同じ発表の投影 URL を、違う #番号 で開いても手元に合わせる
  const sameSession = await ctx.newPage();
  await sameSession.goto(popup2.url().replace(/#\d+$/, '#1'));
  await sameSession.waitForSelector('[data-testid=projector] iframe');
  await wait(400);
  ok('違う #番号 で開いた投影も手元（3）に合わせる', (await sameSession.getByTestId('projector').getAttribute('data-page')) === '3');

  // ポップアップを止められたとき
  const blocked = await newCtx(browser, { viewport: { width: 1280, height: 800 } });
  await blocked.addInitScript(() => { window.open = () => null; });
  const bp = await blocked.newPage();
  await bp.goto(base);
  await bp.waitForSelector('main iframe');
  await bp.keyboard.press('p');
  await wait(200);
  ok('ポップアップを止められたら許可のしかたを出す', (await bp.getByRole('alert').filter({ hasText: 'ポップアップ' }).innerText()).includes('ポップアップ'));
  await bp.screenshot({ path: `${shots}/step2-blocked.png` });
  await blocked.close();

  ok('コンソールエラーなし', errs.length === 0, JSON.stringify(errs));
  await browser.close();
  console.log(results.join('\n'));
  if (results.some((r) => r.startsWith('FAIL'))) process.exitCode = 1;
})();
