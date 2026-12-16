# Step 1 の確かめ方の記録（2026-12-16）

## 環境

- Next.js 16.5.2 / React 19.3.1（`package-lock.json` で固定）
- 確かめた環境の Node.js は 22.23.5（作業用のコンテナ）。手元と Vercel は Node.js 24 LTS にそろえる（`.nvmrc`・`engines`）
- ブラウザは Playwright の Chromium（ヘッドレス）、表示の大きさ 1280×800 と 1920×1080、倍率 1

## ビルド

- `npm ci`：成功（脆弱性 0 件）
- `npm run lint`：エラーなし
- `npm run build`：成功。`/` は静的に出力
- `npm run dev`：起動し、`/` が 200

## 画面（`scripts/check-step1.cjs`、45 項目すべて PASS）

- PASS 1280x800 開いた直後は 1 / 5 
- PASS 1280x800 台本の欄は閉じている 
- PASS 1280x800 5枚目 16:9 の四隅が見える（台本閉） {"x":272,"y":133.25,"w":984,"h":553.5}
- PASS 1280x800 5枚目 16:9 の四隅が見える（台本開） {"x":330.21875,"y":76,"w":867.546875,"h":488}
- PASS 1280x800 5枚目の台本 
- PASS 1280x800 iframe は 1280x720 で組む 
- PASS 1280x800 5枚目で → は止まる 
- PASS 1280x800 #0 は 1 枚目 
- PASS 1280x800 #9 は 1 枚目 
- PASS 1280x800 #abc は 1 枚目 
- PASS 1280x800 #3 で再読み込みすると 3 枚目 
- PASS 1280x800 reload 後も 3 枚目 
- PASS 1280x800 1枚目で ← は止まる 
- PASS 目次の名前 ["1\nminori space とは","2\n見出しだけのページ","3\nページ 3","4\n表と浮き出し","5\n最後のページ"]
- PASS 1枚目の台本は改行を保つ "こんにちは。今日は minori space のスライドの見本を紹介します。\nこの台本は 2 行で、改行がそのまま出るかを確かめます。"
- PASS 本文クリック後も → が効く 
- PASS 2枚目は「台本はありません」 
- PASS 本文クリック後も N が効く 
- PASS 目次クリックで 4 枚目 
- PASS 目次クリック後も ← が効く 
- PASS 親から iframe の中は触れない（別オリジン扱い） 
- PASS 3枚目の画像が出る 320
- PASS サムネイルのクリックで 5 枚目 
- PASS head の先頭が CSP の meta <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
- PASS iframe はクリックと Tab の対象外 
- PASS 共通 CSS が CSP の下で効く 48px
- PASS iframe sandbox は空（権限なし） {"sandbox":"","tab":-1,"pe":"none","csp":"<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\">"}
- PASS 4枚目の浮き出し要素は最初から見える ["1","1","1"]
- PASS 1280x800 外への通信 0 件 []
- PASS 1280x800 コンソールエラーなし []
- PASS 1920x1080 開いた直後は 1 / 5 
- PASS 1920x1080 台本の欄は閉じている 
- PASS 1920x1080 5枚目 16:9 の四隅が見える（台本閉） {"x":272,"y":93.25,"w":1624,"h":913.5}
- PASS 1920x1080 5枚目 16:9 の四隅が見える（台本開） {"x":401.328125,"y":76,"w":1365.328125,"h":768}
- PASS 1920x1080 5枚目の台本 
- PASS 1920x1080 iframe は 1280x720 で組む 
- PASS 1920x1080 5枚目で → は止まる 
- PASS 1920x1080 #0 は 1 枚目 
- PASS 1920x1080 #9 は 1 枚目 
- PASS 1920x1080 #abc は 1 枚目 
- PASS 1920x1080 #3 で再読み込みすると 3 枚目 
- PASS 1920x1080 reload 後も 3 枚目 
- PASS 1920x1080 1枚目で ← は止まる 
- PASS 1920x1080 外への通信 0 件 []
- PASS 1920x1080 コンソールエラーなし []

## 補足

- 親の画面からは、sandbox の iframe の中の文書に触れない（`contentDocument` が `null`）ことも確かめた
- 親の画面にはまだ CSP を付けていない（Next.js の開発用サーバーがインラインのスクリプトを使うため）。親の CSP は Step 3（Vercel に出すとき）に足して、画像と CSS が出るかを確かめ直す
- 5 枚目の四隅の目印は、本文の枠（左 96・上 64・幅 1120・高さ 604）の四隅に置いている。背景色はページ全体に塗る
