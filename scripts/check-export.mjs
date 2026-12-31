// 書き出しを通しで確かめる：PowerPoint を作ってダウンロード→中を読む→PDF 用のページを印刷する
// 使い方: pnpm drive export
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { sessionFor } from "./session.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
const shots = process.argv[2] || "/tmp";
const LAYOUTS = ["cover", "section", "bullets", "cards", "steps", "barChart", "lineChart", "ring", "table", "twoCols", "numbers", "message"];
const NOTES = "ここだけの台本";
const ASIDE = "よけた下書き";
const HEAD = "書き出しの確かめ";
const step = (name) => console.log("ok", name);

// 言語の設定がない Linux では、日本語のファイル名が download に置きかわる
const browser = await chromium.launch({ env: { ...process.env, LC_ALL: "C.UTF-8" } });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addCookies([{ name: "better-auth.session_token", value: process.env.SESSION_COOKIE, url: base }]);
await ctx.addInitScript(() => {
  window.printed = 0;
  window.print = () => (window.printed += 1);
});
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
const outside = [];
ctx.on("weberror", (e) => errors.push(String(e.error())));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
ctx.on("request", (r) => {
  if (!/^(data|blob|about):/.test(r.url()) && !r.url().startsWith(base)) outside.push(r.url());
});

const pdfOf = async (target, name) => {
  const bytes = await target.pdf({ path: `${shots}/${name}.pdf`, preferCSSPageSize: true, printBackground: false });
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const sheet = await doc.getPage(i);
    const { width, height } = sheet.getViewport({ scale: 1 });
    const { fnArray, argsArray } = await sheet.getOperatorList();
    pages.push({
      ratio: width / height,
      text: (await sheet.getTextContent()).items.map((t) => t.str).join(""),
      fills: argsArray.filter((_, k) => fnArray[k] === OPS.setFillRGBColor).map((args) => String(args[0]).toLowerCase()),
      pictures: fnArray.filter((f) => f === OPS.paintImageXObject).length,
    });
  }
  return pages;
};
const openPrint = async (from) => {
  const [popup] = await Promise.all([ctx.waitForEvent("page"), from.getByRole("link", { name: "PDF にする" }).click()]);
  await popup.waitForFunction(() => window.printed === 1);
  return popup;
};

try {
  await page.goto(base, { waitUntil: "networkidle" });
  const webp = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 200 });
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#3D7330";
    paint.fillRect(0, 0, 320, 200);
    paint.fillStyle = "#F5C26B";
    paint.fillRect(160, 0, 160, 200);
    return canvas.toDataURL("image/webp");
  });
  const made = await ctx.request.post(`${base}/api/canvas`, { data: { title: `${HEAD}/1`, templateId: "builtin-minori", layouts: LAYOUTS } });
  const { id } = await made.json();
  const head = await (await ctx.request.get(`${base}/api/canvas/${id}`)).json();
  const { slides } = await (await ctx.request.get(`${base}/api/canvas/${id}/slides?from=0`)).json();
  const [first] = slides;
  first.notes = NOTES;
  first.els.push(
    { id: "photo", t: "image", x: 880, y: 420, w: 240, h: 240, r: 24, src: webp },
    { id: "aside", t: "text", x: 1400, y: 100, w: 300, h: 80, s: ASIDE, fs: 24, c: "ink" },
  );
  const saved = await ctx.request.put(`${base}/api/canvas/${id}`, { data: { rev: head.rev, slides: [first] } });
  assert.equal(saved.status(), 200);

  await page.goto(`${base}/deck/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "書き出す" }).click();
  await page.screenshot({ path: `${shots}/panel.png` });
  const make = async (name) => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PowerPoint を作る" }).click()]);
    const path = `${shots}/${name}.pptx`;
    await file.saveAs(path);
    await page.getByTestId("export-state").getByText("ダウンロードしました。").waitFor();
    const files = unzipSync(new Uint8Array(readFileSync(path)));
    const words = Object.entries(files).filter(([p]) => p.endsWith(".xml")).map(([, b]) => strFromU8(b)).join("");
    return { name: file.suggestedFilename(), files, words };
  };
  const full = await make("with-motion");
  assert.equal(full.name, `${HEAD}_1.pptx`);
  assert.equal(Object.keys(full.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).length, LAYOUTS.length);
  assert.ok(full.words.includes("<p:timing>") && full.words.includes(NOTES) && !full.words.includes(ASIDE));
  step("PowerPoint をダウンロードできる。台本はノートに入り、枠の外の下書きは入らない");
  const media = Object.keys(full.files).filter((p) => p.startsWith("ppt/media/"));
  assert.deepEqual(media, ["ppt/media/image1.jpeg"]);
  assert.equal(Buffer.from(full.files[media[0]]).readUInt16BE(0), 0xffd8);
  step("WebP の画像は、PowerPoint で開ける形になる");
  await page.getByLabel("動きも付ける").uncheck();
  await page.getByLabel("台本をノートに入れる").uncheck();
  const plain = await make("plain");
  assert.ok(!plain.words.includes("<p:timing>") && !plain.words.includes(NOTES));
  step("動きと台本を外して作れる");

  const popup = await openPrint(page);
  await popup.screenshot({ path: `${shots}/print-page.png` });
  assert.equal(await popup.title(), `${HEAD}/1`);
  const pages = await pdfOf(popup, "canvas");
  assert.equal(pages.length, LAYOUTS.length);
  assert.ok(pages.every((p) => Math.abs(p.ratio - 16 / 9) < 0.01 && p.text.trim() !== ""));
  const all = pages.map((p) => p.text).join("");
  assert.ok(!all.includes(NOTES) && !all.includes(ASIDE) && !all.includes("読み込んで") && !all.includes("準備ができました"));
  assert.equal(pages[0].pictures, 1);
  assert.ok(pages[1].fills.includes("#a65c3a"), pages[1].fills.join());
  step("PDF に、背景の色と画像が残る");
  step("画面で作った資料を、1 枚 1 ページの PDF にできる。台本とアプリの部品は出ず、白紙のページもない");
  await popup.close();

  await page.goto(`${base}/deck/sample`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "書き出す" }).click();
  assert.equal(await page.getByRole("button", { name: "PowerPoint を作る" }).count(), 0);
  const sample = await openPrint(page);
  const html = await pdfOf(sample, "html");
  assert.equal(html.length, 5);
  assert.equal(html[2].pictures, 1);
  assert.ok(html[4].fills.includes("#172033"), html[4].fills.join());
  await sample.close();
  step("取り込んだ HTML の資料は、PDF だけを出せる");

  await ctx.route(`**/api/decks/${id}/slides/2?notes=0`, (route) => route.abort(), { times: 1 });
  const broken = await ctx.newPage();
  await broken.goto(`${base}/deck/${id}/print`);
  await broken.getByText("読み込めなかったページ：2").waitFor();
  assert.equal(await broken.evaluate(() => window.printed), 0);
  await broken.getByRole("button", { name: "もう一度読み込む" }).click();
  await broken.waitForFunction(() => window.printed === 1);
  step("読めないページがあるうちは印刷せず、読み直すと印刷に進む");

  await page.goto(`${base}/deck/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "書き出す" }).click();
  await page.getByRole("button", { name: "共有" }).click();
  assert.equal(await page.getByRole("dialog").count(), 1);
  await page.getByRole("button", { name: "リンクを作る（30 日）" }).click();
  const link = await page.getByTestId("share-url").inputValue();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  step("「書き出す」と「共有」は、どちらか 1 つだけ開き、Esc で閉じる");

  const stranger = await browser.newContext();
  const visitor = await stranger.newPage();
  await visitor.goto(link, { waitUntil: "networkidle" });
  await visitor.getByRole("button", { name: "次のスライド" }).waitFor();
  assert.equal(await visitor.getByRole("button", { name: "書き出す" }).count(), 0);
  const visit = await stranger.request.get(`${base}/deck/${id}/print`, { maxRedirects: 0 });
  assert.equal(visit.status(), 307);
  const { cookie } = await sessionFor("other@example.com");
  await stranger.addCookies([{ name: "better-auth.session_token", value: cookie, url: base }]);
  await visitor.goto(`${base}/deck/${id}/print`, { waitUntil: "networkidle" });
  assert.equal(await visitor.getByTestId("print-sheet").count(), 0);
  assert.ok(!(await visitor.content()).includes(HEAD));
  await stranger.close();
  step("共有のページに「書き出す」は出ず、ログインしていない人とほかの人は PDF 用のページを開けない");

  assert.deepEqual(outside, []);
  assert.deepEqual(errors.filter((e) => !e.includes("ERR_FAILED")), []);
  console.log("すべて通りました");
} catch (e) {
  await page.screenshot({ path: `${shots}/fail.png` });
  writeFileSync(`${shots}/errors.txt`, errors.join("\n"));
  console.log("画面のエラー:", errors);
  throw e;
} finally {
  await browser.close();
}
