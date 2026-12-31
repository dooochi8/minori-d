# Step 3 の準備（Google ログイン・Turso・Vercel）

ここは平野さんの手で行うところです。終わったら、手元で Google ログインを試し、Vercel にデプロイします。

## 1. Google のログイン（OAuth クライアント）

1. Google Cloud Console で新しいプロジェクトを作る（名前の例：minori-space）
2. 「API とサービス」→「OAuth 同意画面」で、種類は「外部」、テストユーザーに自分の Gmail を足す（公開はしない）
3. 「認証情報」→「OAuth クライアント ID を作成」→ 種類は「ウェブ アプリケーション」
4. 承認済みのリダイレクト URI に次の 2 つを入れる
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<Vercel の URL>/api/auth/callback/google`
5. 出てきたクライアント ID とシークレットを控える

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

1. Turso で DB を作る（例：`minori-space`）
2. DB の URL（`libsql://…`）とトークンを控える
3. 手元から Turso にマイグレーションを当てる

```sh
DATABASE_URL=libsql://… DATABASE_AUTH_TOKEN=… pnpm db:migrate
```

## 4. Vercel

1. 個人の Vercel でこのリポジトリを Import する（Node.js は package.json の engines で 24 になる）
2. Environment Variables に次を入れる
   - `BETTER_AUTH_SECRET`（手元とは別の値にする）
   - `BETTER_AUTH_URL`（`https://<Vercel の URL>`）
   - `GOOGLE_CLIENT_ID`・`GOOGLE_CLIENT_SECRET`
   - `ALLOWED_EMAILS`
   - `DATABASE_URL`・`DATABASE_AUTH_TOKEN`（3. の値）
   - `ENABLE_EXPERIMENTAL_COREPACK`（`1`。`package.json` に書いた pnpm の版を使わせるため。入れないと、選ばれた pnpm の版によっては install が失敗する）
3. デプロイして、Vercel の URL でもログインできることを確かめる

## 鍵がなくても確かめられること

`scripts/check-step3.mjs` は、DB にユーザーとセッションを直接入れて「ログインした状態」を作り、ログインなし・偽のクッキー・許可リストにないアカウント・確認されていないメール・ログアウト・`next` の戻り先を試す。Google との行き来そのものは、1. の鍵ができてから手で試す。
