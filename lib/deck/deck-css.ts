/**
 * スライドの共通 CSS。iframe に入れる文書へ埋め込む（外のファイルは読ませない）。
 * 入力側の CSS は使わず、ここで決めたクラス（要件定義 4-4）だけで描く。
 * 本文の枠は 1280×720 のうち 左 96・上 64・幅 1120・高さ 604。
 */
export const DECK_CSS = `
:root {
  --dd-ink: #1f2430;
  --dd-ink-soft: #5b6272;
  --dd-accent: #2f6fdb;
  --dd-accent-soft: #e8f0fd;
  --dd-pale: #f3f5f9;
  --dd-dark: #172033;
  --dd-line: #d9dee8;
  --dd-font: "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", "Meiryo", system-ui, sans-serif;
}
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 1280px; height: 720px; overflow: hidden; background: #fff; }
body { font-family: var(--dd-font); color: var(--dd-ink); font-size: 24px; line-height: 1.6; }

section.dd-page {
  position: relative;
  width: 1280px;
  height: 720px;
  padding: 64px 64px 52px 96px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 24px;
  background: #fff;
}
section.dd-page > * { flex: none; }

h1 { font-size: 56px; line-height: 1.25; margin: 0; font-weight: 700; }
h2 { font-size: 40px; line-height: 1.3; margin: 0; font-weight: 700; }
p { margin: 0; }
ul, ol { margin: 0; padding-left: 1.4em; }
li + li { margin-top: 8px; }
img { display: block; max-width: 100%; height: auto; border-radius: 8px; }
strong { font-weight: 700; }
em { font-style: normal; color: var(--dd-accent); font-weight: 700; }

table { border-collapse: collapse; width: 100%; font-size: 22px; }
th, td { border-bottom: 1px solid var(--dd-line); padding: 10px 14px; text-align: left; }
th { background: var(--dd-pale); font-weight: 700; }

.dd-title { font-size: 48px; line-height: 1.3; font-weight: 700; margin: 0; }
.dd-eyebrow { font-size: 20px; font-weight: 700; letter-spacing: 0.08em; color: var(--dd-accent); }
.dd-lead { font-size: 28px; color: var(--dd-ink-soft); }
.dd-small { font-size: 18px; color: var(--dd-ink-soft); }
.dd-num { font-size: 36px; font-weight: 700; color: var(--dd-accent); font-variant-numeric: tabular-nums; }
.dd-tag {
  display: inline-block; font-size: 18px; font-weight: 700; padding: 4px 14px;
  border-radius: 999px; background: var(--dd-accent-soft); color: var(--dd-accent);
}
.dd-card { border-radius: 16px; padding: 24px 28px; background: var(--dd-accent); color: #fff; }
.dd-card .dd-small, .dd-card .dd-num { color: inherit; }
.dd-pale { background: var(--dd-pale); color: var(--dd-ink); }
.dd-card.dd-pale .dd-num { color: var(--dd-accent); }
.dd-dark { background: var(--dd-dark); color: #fff; }
.dd-row { display: flex; flex-direction: row; gap: 24px; align-items: stretch; }
.dd-row > * { flex: 1 1 0; }
.dd-row > .dd-tag { flex: none; }
.dd-col { display: flex; flex-direction: column; gap: 16px; }
.dd-grid-2, .dd-grid-3, .dd-grid-4 { display: grid; gap: 24px; }
.dd-grid-2 { grid-template-columns: repeat(2, 1fr); }
.dd-grid-3 { grid-template-columns: repeat(3, 1fr); }
.dd-grid-4 { grid-template-columns: repeat(4, 1fr); }
.dd-list { list-style: none; padding: 0; }
.dd-list > li { position: relative; padding-left: 28px; }
.dd-list > li::before {
  content: ""; position: absolute; left: 0; top: 0.6em; width: 12px; height: 12px;
  border-radius: 3px; background: var(--dd-accent);
}

/* ページの直下に .dd-dark を置くと、ページ全体の背景になる */
section.dd-page:has(> .dd-dark) { background: var(--dd-dark); }
section.dd-page > .dd-dark {
  position: absolute; inset: 0;
  padding: 64px 64px 52px 96px;
  display: flex; flex-direction: column; justify-content: space-between; gap: 24px;
}
section.dd-page > .dd-dark > .dd-row:first-child,
section.dd-page > .dd-dark > .dd-row:last-child { justify-content: space-between; }

/*
 * 浮き出し（.dd-in・.dd-d1〜6）。body に .dd-animate があるときだけ動かす。
 * ないとき（アニメーションを切ったとき・サムネイル）は、最初から全部見せる。
 * ページを開くたびに iframe の文書を作り直すので、同じページに戻ったときももう一度出る。
 */
.dd-in { opacity: 1; }
@keyframes dd-in {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
}
.dd-animate .dd-in { animation: dd-in 0.5s ease-out both; animation-delay: 0.1s; }
.dd-animate .dd-d1 { animation-delay: 0.25s; }
.dd-animate .dd-d2 { animation-delay: 0.5s; }
.dd-animate .dd-d3 { animation-delay: 0.75s; }
.dd-animate .dd-d4 { animation-delay: 1s; }
.dd-animate .dd-d5 { animation-delay: 1.25s; }
.dd-animate .dd-d6 { animation-delay: 1.5s; }
`;
