# minori space

スライドを「作る → 動きを付ける → 発表する → 共有する」ための、自分用のアプリです。画面で組み立てるほか、AI などが書いた HTML も取り込めます。会社の PowerPoint・PDF から、その会社のスライドの型を作れます。学習用のクローンとして、要件定義（DigiRiseDeck風ツール 要件定義 v0.7.1）の Step ごとに作ります。進み具合は Linear のプロジェクト「minori space」で管理しています。

## 画面で作る（`/deck/[id]/edit`）

- 「新しく作る」で型とはじめのスライドを選ぶ。ひな形は 14 種類（表紙・章の扉・箇条書き・比較・カード・手順・数字・グラフ・表など）
- 部品（文字・図形・画像・アイコン・表・グラフ・割合の輪）を足し、ドラッグで動かす・大きさを変える・吸い付ける。文字はダブルクリックでその場で直す
- 動きは 28 種類。「おまかせ」は位置と大きさから出る順番を決める（AI は呼ばない）
- 直しは自動で保存する。ほかの画面での直しとぶつかったときは、上書きせずに知らせる
- キー：⌘Z・⇧⌘Z・⌘C・⌘X・⌘V・⌘D・⌘A・矢印（Shift で 10 ずつ）・Delete・Enter（文字を直す）・PageUp/PageDown（前後のスライド）

正本は JSON（`lib/canvas/schema.ts`）で、HTML は編集・見る・発表・共有のどれも `lib/canvas/render.ts` が作ります。色は「主役の色」のような名前で持つので、型を替えると色も替わります。資料は型の写しを持つので、型を直したり消したりしても、作った資料は変わりません。

## 会社の型（`/templates`）

- `.pptx`・`.potx`：テーマの色と書体、マスターとレイアウトの背景・飾り・ロゴ、見出しと本文の場所を読む
- `.pdf`：ページを描いて、どのページにもある背景・よく使う色・書体・見出しの場所を見つける
- 見本を見ながら、色・書体・ロゴ・背景・見出しの場所を直して保存する

ファイルはブラウザの中だけで読み、サーバーには送りません。DB に入るのは、できあがった型（色・書体の名前・ロゴと背景の画像・場所）だけです。マスターに書いてある文字（社名など）は型に入ります。スライドの文章は入りませんが、PDF と、写真を敷いた表紙では、背景の絵として表紙の画像が入ります。

読めないもの：EMF・WMF の画像、アニメーション、グラフや表の書式、縦向きの PDF、パスワード付きのファイル。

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
- ログインしていないと `/login?next=…` に回る。戻り先は `/`・`/deck/…`・`/templates` だけ
- 準備（Google・Turso・Vercel）は `docs/setup-step3.md`

## いまできること（Step 4）

- `/` が自分の資料の一覧（カードにタイトル・枚数・更新日）。アーカイブで外す・戻す
- 「HTML を取り込む」でファイルを選ぶか貼り付ける（1 MiB・20 枚まで）。約束に合わないときは「3 ページ目：タグ script は使えない」のように理由が出る
- 資料のページは `/deck/[id]`。本文はページごとに取ってくる。同梱のサンプルは `/deck/sample`
- 検査の単体テストは `pnpm test`

## いまできること（Step 5）

- 資料のページの「共有」から、期限 30 日のリンクを作る・作り直す・自分だけに戻す。URL は作ったときに 1 回だけ出る
- 共有のページ（`/s/…`）はログインなしで見られる。台本は出ない。無効・期限切れ・存在しないリンクはどれも同じ 404
- アーカイブするとリンクは無効になり、戻しても生き返らない

## 動かし方

Node.js 24 LTS（`.nvmrc`）と pnpm 11 を使います。検査と進め方は [docs/development.md](docs/development.md)、エージェント向けのルールは [AGENTS.md](AGENTS.md) にあります。

```sh
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local   # 中身を埋める（docs/setup-step3.md）
pnpm db:migrate              # local.db に表を作る
pnpm dev                     # http://localhost:3000
pnpm build
```

変更のあとは `pnpm verify`（lint・型・試験・build）と `pnpm drive`（ブラウザでの通し確認）を回します。Step ごとの記録は `docs/step*-check.md` にあります。読み取りの見本（架空の会社）は `tests/fixtures/` にあります。

## スライドの HTML の約束（要約）

- いちばん外側には `section.dd-page` だけを並べる。1 つが 1 枚
- 台本は各ページ直下の `aside.dd-notes`（文字と `br` だけ）
- 使えるタグ・属性・クラスは許可リストだけ。画像は `data:` の PNG・JPEG・WebP だけ
- 断る例は `samples/invalid.html` と、その理由の表 `samples/invalid.md`

## ディレクトリ

| 場所 | 中身 |
|---|---|
| `app/` | 画面（Next.js App Router） |
| `components/editor/`・`components/templates/` | 編集画面・会社の型の画面 |
| `lib/canvas/` | 画面で作る資料の形・描く・動き・ひな形・保存 |
| `lib/brand/` | PowerPoint・PDF から型を読み取る |
| `components/deck/` | ビューアと 1 枚を描く部品（`SlideFrame`） |
| `lib/deck/` | HTML をページに分ける処理、共通 CSS、iframe に入れる文書の組み立て |
| `samples/` | 同梱のサンプル（正しい 5 枚・不正サンプルと理由の表） |
| `scripts/` | 検査と、確かめ方のスクリプト |
| `.agents/skills/` | 開発で使うスキル（pstack など。[一覧](docs/skills.md)） |
