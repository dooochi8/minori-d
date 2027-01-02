# Step 5 の確かめ方の記録（2026-12-16）

手元のファイル DB で、`scripts/check-step5.mjs` の 34 項目がすべて PASS。Step 1〜4 のスクリプトと `npm test` も全部 PASS のまま。

- PASS 共有は既定でオフ 
- PASS 新しい資料の公開範囲は private 
- PASS リンクは作ったときに URL の全部を見せる http://localhost:3123/s/7wCdH89mBaEamGn1nGE4YNYVX5a0EpOfuCP5BcAa2A0
- PASS DB にはトークンそのものではなくハッシュ 
- PASS トークンは 256 ビット（base64url 43 文字） 
- PASS 共有の画面に「保存したものは消せません」 
- PASS 共有の画面に印刷のボタンがない 
- PASS 開き直すと URL は出ない（出し直せない） 
- PASS ログインなしで開ける 
- PASS HTML・画面のデータ（RSC）に台本がない 
- PASS Cache-Control: no-store no-store
- PASS Referrer-Policy: no-referrer 
- PASS noindex（ヘッダーと meta） 
- PASS API の返事（5 枚とも）に台本がない 
- PASS 共有のページでは N を押しても台本の欄が出ない 
- PASS 共有のページに発表者ツールのボタンがない 
- PASS 共有のページの通信のどこにも台本がない 
- PASS 公開用のタイトルは資料名 
- PASS 自分だけに戻すと古い URL は 404 
- PASS 自分だけに戻すと API も 404 
- PASS 開いたままの画面から次のページは取れない 
- PASS もう一度リンクにすると新しい URL は開ける 
- PASS もう一度リンクにしたあとの古い URL は 404 
- PASS 作り直したあとの古い URL は 404 
- PASS 作り直した URL は開ける 
- PASS 有効なリンクは 1 本だけ 
- PASS 同時に作られても有効なのは 1 本（DB が 2 本目を断る） 
- PASS 期限切れは 404 
- PASS 期限切れのあと作り直せる 
- PASS 期限は 30 日 30
- PASS アーカイブすると 404 
- PASS アーカイブから戻しても古いリンクは生き返らない 
- PASS 無効・期限切れ・存在しないリンクは同じ 404 
- PASS API の 404 も同じ 

## 作りのメモ

- トークンは 32 バイトの乱数（base64url で 43 文字）。DB には SHA-256 のハッシュと期限・無効にした日時だけを持つ
- 資料ごとに、無効にしていないリンクは 1 本だけ。部分ユニーク索引（`revoked_at is null`）で DB が守り、作り直しは「古いのを無効にする→新しいのを入れる」を 1 つのトランザクションで行う
- 公開のページ（`/s/[token]`）も、ページごとの本文の API（`/api/s/[token]/slides/[n]`）も、毎回「組み合わせ・期限・無効・公開範囲・アーカイブ」を確かめる
- トークンは共有のページが確かめ、合わなければ 404 を返す。以前は Cache Components のために `proxy.ts` で確かめていたが、2027-01-02 に両方をやめた。`/s/%` のように解けない URL は、Next.js が中身のない 500 を返す
- 台本は、公開用のページの HTML・画面のデータ・API の返事のどれにも入れない（本文の API は `notes: null` を返す）
- 確かめていないこと：公開先のログに共有の URL が残らないこと。残らないよう、Workers のログの保存は切ってある（`wrangler.jsonc` の `observability`。要件定義 7. の 6）
