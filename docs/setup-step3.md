# Step 3 の準備（Google ログイン・Turso・Cloudflare）

Google の鍵作りと、Turso・Cloudflare へのログインは平野さんの手で行います。残りは CLI で進められます。公開と本番 DB の migration は、平野さんの承認を取ってから行います。

## 1. Google のログイン（OAuth クライアント）

1. Google Cloud Console で新しいプロジェクトを作る（名前の例：minori-space）
2. 「API とサービス」→「OAuth 同意画面」で、種類は「外部」、テストユーザーに自分の Gmail を足す（公開はしない）
3. 「認証情報」→「OAuth クライアント ID を作成」→ 種類は「ウェブ アプリケーション」
4. 承認済みのリダイレクト URI に次の 2 つを入れる
   - `http://localhost:3000/api/auth/callback/google`
   - `https://minori-space.<サブドメイン>.workers.dev/api/auth/callback/google`

   `<サブドメイン>` は Cloudflare のアカウントごとの名前で、minori_v2 と同じ。ダッシュボードの Workers か `wrangler deploy` の出力で分かる
5. 出てきたクライアント ID とシークレットを控える（JSON をダウンロードしてもよい。リポジトリの中には置かない）

## 2. 手元で動かす

```sh
cp .env.example .env.local
# .env.local を埋める：
#   BETTER_AUTH_SECRET  … openssl rand -base64 32
#   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET … 1. で控えた値
#   ALLOWED_EMAILS      … 自分の Gmail
pnpm db:migrate   # local.db に表を作る
pnpm dev
```

`http://localhost:3000` を開くとログイン画面に回る。自分の Gmail で入れること、別の Google アカウントでは「入れません」と出ることを確かめる。

## 3. Turso

```sh
turso auth login
turso db create minori-space          # 置き場所は東京（aws-ap-northeast-1）のグループ
turso db show minori-space --url      # DATABASE_URL に入れる
turso db tokens create minori-space   # DATABASE_AUTH_TOKEN に入れる
```

手元から Turso にマイグレーションを当てる。表が増える変更を公開するときは、公開より先に当てる。

```sh
DATABASE_URL=libsql://… DATABASE_AUTH_TOKEN=… pnpm db:migrate
```

## 4. Cloudflare

Cloudflare Workers に [OpenNext](https://opennext.js.org/cloudflare) で載せる。設定は `wrangler.jsonc`、Worker の名前は `minori-space`。アカウントは minori_v2 と同じものを使い、Worker と DB は分ける。

1. `pnpm exec wrangler whoami` で、対象のアカウントにログインしていることを確かめる（していなければ `pnpm exec wrangler login`）
2. 次の 7 つを `.env.cloudflare` に書く。Git には入らない。`.env.production` という名前にはしない（Next.js が読み、値が Worker のコードに入る）
   - `BETTER_AUTH_SECRET`（手元とは別の値にする）
   - `BETTER_AUTH_URL`（`https://minori-space.<サブドメイン>.workers.dev`）
   - `GOOGLE_CLIENT_ID`・`GOOGLE_CLIENT_SECRET`
   - `ALLOWED_EMAILS`
   - `DATABASE_URL`・`DATABASE_AUTH_TOKEN`（3. の値）
3. Secret を登録する。Worker がまだなければ作るか聞かれるので、Yes と答える

   ```sh
   pnpm exec wrangler secret bulk .env.cloudflare
   ```

4. `pnpm exec wrangler secret list` で 7 つの名前があることを確かめてから、`.env.cloudflare` を消す
5. 公開する。`main` の最新でないときと、Next.js が読む `.env.local` などがあるときは止まる（値が Worker のコードに入るため）。手元で動かすクローンとは分けておくとよい

   ```sh
   pnpm deploy:cloudflare
   ```

6. 出てきた URL でログインできること、別の Google アカウントでは入れないことを確かめる

- 戻すとき：`pnpm exec wrangler rollback`（DB の中身は戻らない）
- ログ：共有リンクの URL にトークンが入るので、保存しない設定にしている。調べるときだけ `pnpm exec wrangler tail` で見る
- 無料プランは、1 回のリクエストに使える CPU 時間が 10 ミリ秒まで（[Workers の上限](https://developers.cloudflare.com/workers/platform/limits/)）。続けて超えるとエラー 1102 で止まる。2027-01-02 に公開した版を、ログインなしで 32 回測ると、中央値 77 ミリ秒・最大 449 ミリ秒で、29 回が 10 ミリ秒を超えた（エラーは 0 回）。ログイン後の操作は測っていない。起動した直後の 1 回目と、大きい HTML の取り込みは特に超えやすい。測るときは `pnpm exec wrangler tail --format json` の `cpuTime` を見る。共有リンクの URL も出るので、出力は保存・共有しない
- `http://` で開いたとき：`.dev` はブラウザが必ず `https://` で開くドメイン（HSTS preload）なので、`workers.dev` のままなら何もしない。独自ドメインに変えるときは、Cloudflare の「Always Use HTTPS」を入れる

## 鍵がなくても確かめられること

`scripts/check-step3.mjs` は、DB にユーザーとセッションを直接入れて「ログインした状態」を作り、ログインなし・偽のクッキー・許可リストにないアカウント・確認されていないメール・ログアウト・`next` の戻り先・ログインの回数制限・枠に入れさせないヘッダーを試す。Google との行き来そのものは、1. の鍵ができてから手で試す。
