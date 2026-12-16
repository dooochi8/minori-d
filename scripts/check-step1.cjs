// Step 1 の確かめ方（要件定義 4-2）をブラウザで試すスクリプト。
// 使い方: npm run build && npm start のあと、SESSION_COOKIE=$(node --env-file=.env.local scripts/dev-session.mjs) BASE_URL=http://localhost:3000/deck/sample node scripts/check-step1.cjs
// playwright はこのリポジトリの依存に入れていない（手元に入っているものを使う）。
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
const ok = (name, cond, extra='') => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
(async () => {
  const browser = await chromium.launch();
  for (const [w,h] of [[1280,800],[1920,1080]]) {
    const ctx = await newCtx(browser, { viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const external = [];
    page.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost:3123') && !u.startsWith('data:') && !u.startsWith('about:')) external.push(u); });
    const consoleErrs = [];
    page.on('console', m => { if (m.type()==='error') consoleErrs.push(m.text()); });
    await page.goto(base);
    await page.waitForSelector('iframe');
    const pageNum = () => page.locator('[aria-live=polite]').innerText();
    ok(`${w}x${h} 開いた直後は 1 / 5`, (await pageNum()) === '1 / 5');
    ok(`${w}x${h} 台本の欄は閉じている`, await page.locator('section[aria-label=台本]').count() === 0);
    // corners visible
    const box = async () => {
      const b = await page.locator('main iframe').first().evaluate(el => { const r = el.parentElement.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; });
      return b;
    };
    const vis = (b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h && Math.abs(b.w / b.h - 16/9) < 0.01;
    await page.goto(base + '#5'); await page.waitForTimeout(300);
    const b1 = await box();
    ok(`${w}x${h} 5枚目 16:9 の四隅が見える（台本閉）`, vis(b1), JSON.stringify(b1));
    await page.screenshot({ path: `${shots}/p5-closed-${w}.png` });
    await page.keyboard.press('n'); await page.waitForTimeout(300);
    const b2 = await box();
    ok(`${w}x${h} 5枚目 16:9 の四隅が見える（台本開）`, vis(b2), JSON.stringify(b2));
    await page.screenshot({ path: `${shots}/p5-open-${w}.png` });
    ok(`${w}x${h} 5枚目の台本`, (await page.locator('section[aria-label=台本]').innerText()).includes('四隅'));
    // line wrapping unchanged: check iframe inner layout is fixed 1280 wide
    const iw = await page.locator('main iframe').evaluate(el => el.getAttribute('width') + 'x' + el.getAttribute('height'));
    ok(`${w}x${h} iframe は 1280x720 で組む`, iw === '1280x720');
    await page.keyboard.press('n');
    // → at end stays
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
    ok(`${w}x${h} 5枚目で → は止まる`, (await pageNum()) === '5 / 5' && page.url().endsWith('#5'));
    // invalid hashes
    for (const hsh of ['#0','#9','#abc']) {
      await page.goto('about:blank'); await page.goto(base + hsh); await page.waitForSelector('iframe');
      await page.waitForTimeout(200);
      ok(`${w}x${h} ${hsh} は 1 枚目`, (await pageNum()) === '1 / 5');
    }
    await page.goto('about:blank'); await page.goto(base + '#3'); await page.waitForSelector('iframe'); await page.waitForTimeout(200);
    ok(`${w}x${h} #3 で再読み込みすると 3 枚目`, (await pageNum()) === '3 / 5');
    await page.reload(); await page.waitForTimeout(300);
    ok(`${w}x${h} reload 後も 3 枚目`, (await pageNum()) === '3 / 5');
    await page.goto('about:blank'); await page.goto(base); await page.waitForSelector('iframe');
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
    ok(`${w}x${h} 1枚目で ← は止まる`, (await pageNum()) === '1 / 5');
    if (w === 1280) {
      // TOC titles
      const toc = await page.locator('ol li button').allInnerTexts();
      ok('目次の名前', JSON.stringify(toc.map(t=>t.replace(/^\d+\s*/,''))) === JSON.stringify(['minori space とは','見出しだけのページ','ページ 3','表と浮き出し','最後のページ']), JSON.stringify(toc));
      // notes page1
      await page.keyboard.press('n'); await page.waitForTimeout(100);
      const n1 = await page.locator('section[aria-label=台本] p').innerText();
      ok('1枚目の台本は改行を保つ', n1.split('\n').length === 2, JSON.stringify(n1));
      await page.screenshot({ path: shots + '/p1-notes.png' });
      // click body then keys
      await page.locator('main .' + (await page.locator('main iframe').evaluate(el=>el.parentElement.className.split(' ')[0]))).click();
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
      ok('本文クリック後も → が効く', (await pageNum()) === '2 / 5' && page.url().endsWith('#2'));
      const n2 = await page.locator('section[aria-label=台本]').innerText();
      ok('2枚目は「台本はありません」', n2.includes('台本はありません'));
      await page.keyboard.press('n'); await page.waitForTimeout(100);
      ok('本文クリック後も N が効く', await page.locator('section[aria-label=台本]').count() === 0);
      // TOC click
      await page.locator('ol li button').nth(3).click(); await page.waitForTimeout(150);
      ok('目次クリックで 4 枚目', (await pageNum()) === '4 / 5' && page.url().endsWith('#4'));
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150);
      ok('目次クリック後も ← が効く', (await pageNum()) === '3 / 5');
      // image visible on slide 3
      const fr3 = await (await page.locator('main iframe').elementHandle()).contentFrame();
      const imgOk = await fr3.evaluate(() => { const img = document.querySelector('img'); return img ? (img.complete && img.naturalWidth) : 'none'; });
      const parentAccess = await page.locator('main iframe').evaluate(el => el.contentDocument === null);
      ok('親から iframe の中は触れない（別オリジン扱い）', parentAccess);
      ok('3枚目の画像が出る', imgOk === 320 , String(imgOk));
      await page.screenshot({ path: shots + '/p3.png' });
      // thumbnails
      await page.getByRole('tab', { name: 'サムネイル' }).click(); await page.waitForTimeout(500);
      await page.locator('ol li button').nth(4).click(); await page.waitForTimeout(150);
      ok('サムネイルのクリックで 5 枚目', (await pageNum()) === '5 / 5');
      await page.screenshot({ path: shots + '/thumbs.png' });
      await page.evaluate(() => { location.hash = '#4'; }); await page.waitForTimeout(400);
      await page.screenshot({ path: shots + '/p4.png' });
      // sandbox & CSP
      const fr4 = await (await page.locator('main iframe').elementHandle()).contentFrame();
      const attrs = await page.locator('main iframe').evaluate(el => ({ sandbox: el.getAttribute('sandbox'), tab: el.tabIndex, pe: getComputedStyle(el).pointerEvents }));
      attrs.csp = await fr4.evaluate(() => document.head.firstElementChild.outerHTML);
      ok('head の先頭が CSP の meta', attrs.csp.includes("default-src 'none'; img-src data:; style-src 'unsafe-inline'"), attrs.csp);
      ok('iframe はクリックと Tab の対象外', attrs.tab === -1 && attrs.pe === 'none');
      const font = await fr4.evaluate(() => getComputedStyle(document.querySelector('.dd-title')).fontSize);
      ok('共通 CSS が CSP の下で効く', font === '48px', font);
      ok('iframe sandbox は空（権限なし）', attrs.sandbox === '', JSON.stringify(attrs));
      // dd-in visible
      await page.waitForTimeout(2200);
      const op = await fr4.evaluate(() => [...document.querySelectorAll('.dd-in')].map(e => getComputedStyle(e).opacity));
      ok('4枚目の浮き出し要素が（Step 2 の動きのあと）全部見える', op.length===3 && op.every(o=>o==='1'), JSON.stringify(op));
    }
    ok(`${w}x${h} 外への通信 0 件`, external.length === 0, JSON.stringify(external));
    ok(`${w}x${h} コンソールエラーなし`, consoleErrs.length === 0, JSON.stringify(consoleErrs));
    await ctx.close();
  }
  await browser.close();
  console.log(results.join('\n'));
  if (results.some((r) => r.startsWith('FAIL'))) process.exitCode = 1;
})();
