# Claude・ChatGPT との接続（MCP）

`/api/mcp` が、Claude・Claude Code・ChatGPT・Codex から資料を使うための入口です。いまは読むだけです。作る・直す・戻すは次の段階で足します（HIRANO-955）。

## つながるまで

1. 相手が `/api/mcp` を呼ぶと、401 と、許可の仕組みの場所（`/.well-known/oauth-protected-resource/api/mcp`）を返す
2. 相手は、自分の名前と戻り先を書いた文書の URL を `client_id` にして、`/api/auth/oauth2/authorize` を開く
3. ログインしていなければ `/login`（Google）、そのあと `/oauth/consent` で本人が許可する
4. 相手は 1 時間の鍵と更新の鍵を受け取り、`/api/mcp` を呼ぶ

OAuth は Better Auth の `mcp()` と `cimd()`、MCP は公式の `@modelcontextprotocol/server` を使います。画面の「AI とつなぐ」（`/connections`）で、登録する URL を見て、接続を切れます。

## 守ること

| 決めたこと | 場所 | 理由 |
|---|---|---|
| つなげる相手は 4 つの URL だけ。匿名の登録は閉じる | `lib/mcp/clients.ts` | 知らないアプリに許可の画面を出させない。`client_id` の URL を読みに行く先も限れる |
| 呼ばれるたびに、許可・許可リスト・鍵の発行時刻を DB で確かめる | `lib/mcp/access.ts` | 署名つきの鍵は単独では取り消せない。切った接続と、許可リストから外した人をすぐ止める |
| 道具は、ログインした人の id だけを受け取って作る | `lib/mcp/server.ts` | ほかの人の資料を指す引数を持たせない |
| 画像は「[画像]」にし、返す長さに上限を置く | `lib/mcp/slides.ts` | 相手が受け取れる長さに収める |
| 2025 年版の MCP にも応える | `app/api/mcp/route.ts` | Claude は 2025-11-25 版で動き、ChatGPT の版は公開されていない（2027-01-02） |
| 共有リンク・アーカイブ・型の変更は道具にしない | `lib/mcp/server.ts` | 本人の決定（2027-01-02） |

`client_id` の文書を読む通信は、決めた 2 つのホスト名に限った普通の `fetch` です。Better Auth は接続先の IP を固定する実装を求めますが、Workers の `fetch` では IP を選べません。どこへでも送れる状態にはならないので、ホスト名を固定することで代えています。

## 選ばなかった形

- `@cloudflare/workers-oauth-provider` で Worker を包む形：許可の記録が KV と Turso に分かれ、OpenNext が作る Worker の入口も自分で持つことになる。
- 固定のトークンを渡す形：ChatGPT が対応していない。漏れたときに止める単位も粗い。

## 確かめ方

`tests/mcp.test.ts` が許可から取り消しまでを、`pnpm drive mcp` が同じ流れを画面つきで試します。`pnpm drive` では相手の文書を読む代わりに、試し用の相手を DB に入れます。Claude と ChatGPT の実物とのつなぎは、公開したあとに手で確かめます。
