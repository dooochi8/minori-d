# Step 4 の確かめ方の記録（2026-12-16）

手元のファイル DB（libSQL）で確かめた。`scripts/check-step4.mjs` の項目がすべて PASS。検査の単体テスト（`npm test`、58 件）もすべて PASS。Step 1〜3 のスクリプトも、ビューアの場所を `/deck/sample` に変えて全部 PASS のまま。

- PASS 0 枚は断る 422
- PASS 20 枚ちょうどは取り込める 
- PASS 上限の直前（19 枚）は取り込める 
- PASS 21 枚は断る 
- PASS 1 MiB ちょうど（日本語の UTF-8）は取り込める 201
- PASS 1 MiB の直前は取り込める 
- PASS 1 MiB を 1 バイト超えると断る 422
- PASS 大きすぎる送信は中を読まずに断る（413） 413
- PASS 途中のページに危険な HTML があれば断る 422
- PASS 理由は「3 ページ目：タグ script」の形 ["3 ページ目：タグ script は使えない","5 ページ目：img の src は data: の PNG・JPEG・WebP だけ（外部・相対の URL は使えない）"]
- PASS 5 ページ目の理由も返す 
- PASS 断ったときは何も残らない（資料もスライドも） 4/41 → 4/41
- PASS 不正サンプル 30 例が、1 つずつ別のファイルでもそれぞれ断られる 
- PASS 不正サンプルを送っても何も残らない 
- PASS invalid-toplevel-text.html は断る 
- PASS invalid-toplevel-element.html は断る 
- PASS invalid-empty.html は断る 
- PASS 画面でも理由が出る 
- PASS やり直すと取り込めて、資料のページ（/deck/[id]）に移る http://localhost:3123/deck/20261216-sdpa
- PASS 資料名の既定値は 1 枚目の目次の名前 
- PASS 日本語の台本が崩れない（改行も） "こんにちは。今日は minori space のスライドの見本を紹介します。\nこの台本は 2 行で、改行がそのまま出るかを確かめます。"
- PASS 開いたときはページ単位で取る（1 枚目と 2 枚目だけ） ["http://localhost:3123/api/decks/20261216-sdpa/slides/1","http://localhost:3123/api/decks/20261216-sdpa/slides/2"]
- PASS 取り込んだ資料の画像が出る 320
- PASS 再読み込みしても同じページ 
- PASS スライドの中身が原因の外への通信は 0 件 []
- PASS 資料のページの HTML に全ページの本文を入れない 
- PASS 一覧にカード（タイトル・枚数・更新日） minori space とは
- 5 枚 · 更新 2026/12/16 17:09
- アーカイブ
- PASS アーカイブで一覧から外れる 
- PASS アーカイブから戻すと一覧に出る 
- PASS ログインなしで取り込みの API は 401 
- PASS ログインなしでスライドの API は 401 
- PASS ログインなしで資料のページはログイン画面へ 
- PASS ログインなしの返事に資料名が入らない 
- PASS ほかの人はスライドの API で 404 
- PASS ほかの人は資料のページで 404 
- PASS ほかの人の一覧には出ない 

## 作りのメモ

- 検査は `lib/deck/validate.ts`。parse5 で断片として解き、4-4 の許可リストにないタグ・属性・クラス・画像を全部断る。1 ページでとまらず、全ページの理由を「3 ページ目：…」の形で返す
- 断片として解くと `html`・`head`・`body` のタグは黙って消えるので、文字の段階で先に断る。HTML の字句の誤り（parse5 の onParseError）も断る。コメントは取り除いて保存しない
- 画像は `data:image/(png|jpeg|webp);base64` だけ。先頭のバイトで形式を確かめ、元に戻した大きさが 1 MiB までかを見る
- 保存は `db.batch`（libSQL では 1 つのトランザクション）で、資料とスライドをまとめて入れる。失敗すると全部取り消される
- 元のファイルは保存せず、検証のあとに組み直した本文と台本だけを持つ
- `/deck/[id]` は目次（番号と名前）だけを HTML に入れ、本文は `/api/decks/[id]/slides/[n]` からページ単位で取る。投影用の画面は `?notes=0` で台本を取らない
- 同梱のサンプルは `/deck/sample` で、取り込みと同じ検査を通して読む
