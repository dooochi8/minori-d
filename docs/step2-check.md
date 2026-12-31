# Step 2 の確かめ方の記録（2026-12-16）

環境は Step 1 と同じ（Next.js 16.5.2、Playwright の Chromium、1280×800）。`scripts/check-step2.cjs` で 27 項目すべて PASS。Step 1 の `scripts/check-step1.cjs` も 45 項目すべて PASS のまま。

- PASS 浮き出し：開いた直後は見えていない要素がある [0,0,0]
- PASS 浮き出し：時間がたつと全部見える [1,1,1]
- PASS 浮き出し：同じページに戻るともう一度出る [0,0,0]
- PASS A：切ると最初から全部見える [1,1,1]
- PASS A：localStorage に覚える 
- PASS A：再読み込みしても切ったまま [1,1,1]
- PASS A：もう一度押すと戻る 
- PASS F：全画面になる stage-wrap
- PASS 全画面でも → が効く 
- PASS Esc（exitFullscreen）で戻る 
- PASS P：投影用の画面が開く http://localhost:3123/present?deck=sample&session=3bf3d73d-0d5e-40aa-b75b-8f4b0ed7b30c#2
- PASS 投影：開いた直後にいまのページ（2） 
- PASS 投影：台本も操作の部品も出ない ""
- PASS 発表者ツール：台本（2 枚目はなし） 
- PASS 発表者ツール：経過時間 
- PASS 手元で → すると投影も 3 
- PASS 投影で → すると手元も 4 
- PASS 発表者ツール：4 枚目の台本 
- PASS 最後のページでは「最後のスライドです」 
- PASS 経過時間を 0 に戻す 00:03
- PASS 別の発表の投影タブは動かない 
- PASS ほかのビューアのタブは動かない 
- PASS 同じ発表の投影は 4 にそろう 
- PASS 開き直した投影もいまのページ（3） 
- PASS 違う #番号 で開いた投影も手元（3）に合わせる 
- PASS ポップアップを止められたら許可のしかたを出す 
- PASS コンソールエラーなし []

## 補足

- Esc での全画面の解除はブラウザ自身が受け持つため、ヘッドレスでは `document.exitFullscreen()` で代えた。手元の Chrome で Esc を押して戻ることを確かめてほしい
- 同期は `BroadcastChannel`。チャンネル名に資料 ID と発表 ID（タブごとに作る乱数）を入れ、同じ資料・同じ発表のウィンドウだけがそろう
- 浮き出しは CSS のアニメーションだけで動かす（iframe の sandbox はスクリプトを許さないまま）。ページを開くたびに iframe の文書を作り直すので、戻ったときももう一度出る
