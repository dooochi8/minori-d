# minori space

HTML で書いたスライドを「取り込む → 見る → 発表する → 共有する」ための、自分用の資料ポータルです。学習用のクローンとして、要件定義（DigiRiseDeck風ツール 要件定義 v0.7.1）の Step ごとに作ります。進み具合は GitHub Issues（#1〜#9）で管理しています。

## いまできること（Step 1）

- `/` で同梱のサンプル資料（`samples/valid.html`、5 枚）を開くビューア
- 本文は `sandbox`（権限なし）の `iframe srcdoc` で描き、文書の先頭に CSP の `meta` と共通の CSS を埋め込む
- 1280×720 で組み、縦横同じ比率で拡大縮小（本文・サムネイル）
- 目次・サムネイル・← →・N（台本）・URL の `#番号`

## 動かし方

Node.js 24 LTS を使います（`.nvmrc`）。

```sh
npm ci
npm run dev      # http://localhost:3000
npm run build
```

ブラウザでの確かめ方は `scripts/check-step1.cjs`（Playwright を使う）と `docs/step1-check.md` にあります。

## スライドの HTML の約束（要約）

- いちばん外側には `section.dd-page` だけを並べる。1 つが 1 枚
- 台本は各ページ直下の `aside.dd-notes`（文字と `br` だけ）
- 使えるタグ・属性・クラスは許可リストだけ。画像は `data:` の PNG・JPEG・WebP だけ
- 断る例は `samples/invalid.html` と、その理由の表 `samples/invalid.md`

## ディレクトリ

| 場所 | 中身 |
|---|---|
| `app/` | 画面（Next.js App Router） |
| `components/deck/` | ビューアと 1 枚を描く部品（`SlideFrame`） |
| `lib/deck/` | HTML をページに分ける処理、共通 CSS、iframe に入れる文書の組み立て |
| `samples/` | 同梱のサンプル（正しい 5 枚・不正サンプルと理由の表） |
| `scripts/` | 確かめ方のスクリプト |
