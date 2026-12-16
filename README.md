# minori space

HTML で書いたスライドを「取り込む → 見る → 発表する → 共有する」ための、自分用の資料ポータルです。学習用のクローンとして、要件定義（DigiRiseDeck風ツール 要件定義 v0.7.1）の Step ごとに作ります。進み具合は GitHub Issues（#1〜#9）で管理しています。

## いまできること（Step 1）

- 同梱のサンプル資料（`samples/valid.html`、5 枚）を開くビューア（Step 4 からは `/deck/sample`）
- 本文は `sandbox`（権限なし）の `iframe srcdoc` で描き、文書の先頭に CSP の `meta` と共通の CSS を埋め込む
- 1280×720 で組み、縦横同じ比率で拡大縮小（本文・サムネイル）
- 目次・サムネイル・← →・N（台本）・URL の `#番号`

## いまできること（Step 2）

- F で全画面、Esc で戻る
- `.dd-in`・`.dd-d1〜6` の浮き出しが、ページを開くたびに順に出る。A で切り替え（localStorage に覚える）
- P で投影用の画面（`/present`）を別ウィンドウで開き、手元は発表者ツール（台本・次のスライド・経過時間）になる。どちらで送ってもページがそろう

## いまできること（Step 3）

- Google ログイン（Better Auth）。確認済みのメールを、サーバー側の許可リスト（`ALLOWED_EMAILS`）と照らして本人だけ入れる
- DB は Drizzle ＋ libSQL（手元は `file:./local.db`、Vercel では Turso）
- ログインしていないと `/login?next=…` に回る。戻り先は `/` と `/deck/…` だけ
- 準備（Google・Turso・Vercel）は `docs/setup-step3.md`

## いまできること（Step 4）

- `/` が自分の資料の一覧（カードにタイトル・枚数・更新日）。アーカイブで外す・戻す
- 「HTML を取り込む」でファイルを選ぶか貼り付ける（1 MiB・20 枚まで）。約束に合わないときは「3 ページ目：タグ script は使えない」のように理由が出る
- 資料のページは `/deck/[id]`。本文はページごとに取ってくる。同梱のサンプルは `/deck/sample`
- 検査の単体テストは `npm test`

## いまできること（Step 5）

- 資料のページの「共有」から、期限 30 日のリンクを作る・作り直す・自分だけに戻す。URL は作ったときに 1 回だけ出る
- 共有のページ（`/s/…`）はログインなしで見られる。台本は出ない。無効・期限切れ・存在しないリンクはどれも同じ 404
- アーカイブするとリンクは無効になり、戻しても生き返らない

## 動かし方

Node.js 24 LTS を使います（`.nvmrc`）。

```sh
npm ci
cp .env.example .env.local   # 中身を埋める（docs/setup-step3.md）
npm run db:migrate           # local.db に表を作る
npm run dev                  # http://localhost:3000
npm run build
```

ブラウザでの確かめ方は `scripts/check-step*.cjs`（Playwright を使う）と `docs/step*-check.md` にあります。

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
