# 開発手順

道具と進め方は minori_v2 に合わせています。構成（Next.js・Turso）は違うので、D1・iOS・モノレポ向けの検査は入れていません。

## 準備

Node.js 24 と pnpm 11 を使います。違う版では `pnpm install` が止まります（`pnpm-workspace.yaml` の `engineStrict`）。Claude のクラウド環境は既定が Node.js 22 なので、先に切り替えます。切り替えはそのシェルの中だけで効きます。

```bash
for dir in "${NVM_DIR:-}" /opt/nvm "$HOME/.nvm"; do
  if [ -s "$dir/nvm.sh" ]; then export NVM_DIR="$dir"; break; fi
done
. "$NVM_DIR/nvm.sh"
nvm install 24
corepack enable
pnpm install --frozen-lockfile
```

`npm install` は使いません。`package-lock.json` ができたら消します。依存を足すときは `pnpm add` を使います。pnpm 11 は公開から1日たっていない版を避けるので、出たばかりの版は入らないことがあります。

## コマンド

| コマンド | 内容 |
|---|---|
| `pnpm dev` | 手元で動かす（準備は [setup-step3.md](setup-step3.md)） |
| `pnpm verify` | 下の検査・試験・build を全部、順に回す |
| `pnpm lint` | oxlint。警告も失敗にする |
| `pnpm check:harness` | `harness.config.json` の禁止ルール |
| `pnpm check:mistakes` | [指摘の台帳](harness/mistakes.md) の形式と、2回目の扱い |
| `pnpm check:skills` | スキルのリンクと、pstack の原文のハッシュ |
| `pnpm typecheck` | 型 |
| `pnpm test` | `test:app`（アプリ、vitest）と `test:harness`（検査そのもの、node --test） |
| `pnpm drive` | ブラウザでの通し確認 |
| `pnpm build:cloudflare` | 公開先用の組み立て。公開はしない |
| `pnpm deploy:cloudflare` | 公開。本人の承認が要る（[setup-step3.md](setup-step3.md)） |

`pnpm install` は push 前のフック（`.githooks/pre-push`）を有効にします。main 宛ての push を拒否し、lint・harness・台帳・スキル・型を回します。試験と build は CI に任せます。

## lint

minori_v2 と同じ oxlint に、Next.js と jsx-a11y の規則を足しています。次の規則は外しています。

- `nextjs/no-img-element`：画像は小さな固定のものと `data:` だけで、最適化が要らない。
- `jsx-a11y/prefer-tag-over-role`：見た目と動きを変えずに置き換えられない所がある。
- 編集画面だけ `nextjs/no-html-link-for-pages`：保存前に離れると確認を出すため、ページごと移る `<a>` を使う。
- 編集画面だけ `jsx-a11y/no-noninteractive-element-interactions`：一覧のドラッグに使う。キーボードには「前へ・後ろへ動かす」ボタンがある。

## 禁止ルール（harness）

`harness.config.json` のルールは、minori_v2 のうちこのアプリに当てはまる11件です。導入した時点の違反は `harness-baseline.json` に記録し、増えると失敗します。直して減ったときも失敗するので、`node scripts/harness-check.mjs --prune` で縮めます。記録済みのコメントの文だけを直したときは `--rewrite` を使います。上限を手で増やしません。

`code-comment` は、コードに新しいコメントを書くと失敗します。意図は名前と型で表します。

照合は1行ごとの正規表現です。行をまたぐ書き方と、別名を付けた書き方は見逃します。

## ブラウザでの通し確認

`pnpm drive` は、いまのコードを build してから、シナリオごとに空の DB と空いているポートでサーバーを起動します。`.env.local` は要らず、手元の `local.db` も触りません。Playwright は依存に入れていないので、手元に入っているものを使います（別の場所なら `NODE_PATH` で渡します）。

| シナリオ | 確かめること |
|---|---|
| `step1` | ビューア（表示の大きさ、目次、台本、URL の番号） |
| `step2` | 発表モードと発表者ツール |
| `step3` | ログインの境界、許可リスト、戻り先、回数制限、枠に入れさせないヘッダー |
| `step4` | HTML の取り込み、一覧、アーカイブ |
| `step5` | 共有リンクと、台本が漏れないこと |
| `editor` | 編集画面、自動保存、競合 |
| `templates` | PowerPoint・PDF から会社の型を作る |
| `export` | PowerPoint・PDF への書き出し |
| `motion` | 動きつきスライドの JSON の取り込み |
| `scenes` | 動きの見本の資料、場面のひな形、動きを減らす設定 |

`pnpm drive editor` のように選べます。確認が1つも出なかったときも失敗にします。証跡は `.artifacts/drive/<時刻>/` に出て、サーバーの記録（`server.log`）も入ります。Google との行き来は、鍵がないので確かめていません。

`pnpm drive --cloudflare` は、同じシナリオを Cloudflare Workers の実行環境（workerd）で確かめます。Workers ではファイルの DB が使えないので、[sqld](https://github.com/tursodatabase/libsql/releases)（libSQL のサーバー）が要ります。`SQLD_PATH` に置き場所を入れます。公開先で動くコードを変えたら、こちらでも回します。

## Cloudflare

公開先は Cloudflare Workers です。[OpenNext](https://opennext.js.org/cloudflare) が `next build` の結果を Worker に変えます。`pnpm build:cloudflare` は Worker を作り、`wrangler deploy --dry-run` で組み立てまで確かめます（公開はしません）。公開の手順は [setup-step3.md](setup-step3.md)。

OpenNext の対応がまだ足りないので、次のものは使いません（2027-01-02、`@opennextjs/cloudflare` 1.21.2）。

- `cacheComponents`（`"use cache"`・Partial Prerender）：ページがすべて 500 になった。
- `proxy.ts`：試験的な対応で、保守の対象外。ログインの確認は各ページの `requireUser` で行う（`tests/page-guard.test.ts` が見張る）。
- 実行時のファイルの読み取り（lint が止める）：Worker にはリポジトリのファイルがない。文字のファイルは `import text from "./file.html?raw"` で組み込む。

Workers では、ほかにも気を付けることがあります。

- libSQL のクライアントの `concurrency` は無限にしている（`lib/db/index.ts`）。上限があると、待ち行列が別のリクエストの処理を待ち、戻らなくなることがある。
- 無料プランでは、1 回のリクエストから外へ送れるのは 50 回まで。トランザクションの中の SQL は 1 文で 1 回に数える。件数に合わせて文を増やさない。
- 共有リンクの URL にはトークンが入るので、ログの保存を切っている（`wrangler.jsonc`）。
- ログインの回数制限は、`cf-connecting-ip` の接続元ごとに数える（`lib/auth/index.ts`）。指定がないと接続元が分からず、全員まとめて数える。このヘッダーは Cloudflare が付け、ブラウザなどから直接送った値は上書きされる（ほかの Worker を経由した呼び出しには[例外](https://developers.cloudflare.com/fundamentals/reference/http-headers/)がある）。数はメモリに置くので、Worker の実体が分かれると別に数える。ログインした人の接続元は `session.ip_address` にも残る（IPv6 は /64 に丸める）。
- 画面と API のすべてに、ほかのサイトの枠に入れさせないヘッダーを付ける（`next.config.ts`）。共有リンクも、ほかのサイトには埋め込めない。静的ファイルは Worker を通らないので、`public/_headers` で `nosniff` だけを付ける。
