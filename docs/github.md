# PR・CI・レビュー・マージ

対象は GitHub `dooochi8/minori-d`。実行手順の入口は [github-workflow](../.agents/skills/github-workflow/SKILL.md)、Issue は [Issue手順](issues.md)。

## CI

`.github/workflows/ci.yml` が、PR の毎回の push（Draft 中と、積み重ねた PR を含む）と main への push で動く。ジョブは `CI result` の1つで、`pnpm verify` と同じ検査を順に回す。途中の検査が落ちても残りの結果を出す。

- 「CI 緑」は、最新のコミットで `CI result` が成功していること。
- このリポジトリは private なので、Actions の分数を使う。minori_v2 のような並列のジョブには分けず、`ubuntu-latest` だけを使う。有料の大きいランナーは使わない。
- ブラウザの通し確認（`pnpm drive`）は CI に入れていない。手元かクラウドセッションで回し、結果を PR に貼る。
- 競合のある PR では CI が始まらない。競合を解消して push する。
- 支払いや runner が原因の失敗は直そうとせず、PR に書いて本人に知らせる。

## レビュー

PR は Draft で出し、Draft のまま次のレビューを行う。指摘は Low・Nit も根拠と照合し、採用したものは同じブランチで直し、採らないものは理由を PR に残す。

1. すべての PR：Agent ツールで `model` に `opus` を指定したサブエージェントのレビュー。差分、Issue の受け入れ条件、関係する規約を渡し、読み取りだけで指摘を返させる。
2. DB の migration、認証・認可、共有リンク、取り込む HTML、保存の競合に触れる PR：[thermos](../.agents/skills/thermos/SKILL.md) も行う。
3. 認証・認可・外部入力・秘密情報に触れる PR：[security-review](../.agents/skills/security-review/SKILL.md) も行う。

実行できないレビューは、別のもので代えずに「未実施」と PR に書く。エージェントのレビューは人のレビューの代わりに数えない。

minori_v2 はすべての PR で thermos を行う。ここでは、上の境界に触れる PR だけにしている。

## マージ

1. 指摘を直したあと `pnpm verify`（画面・API を変えたら `pnpm drive` も）をやり直し、終了コードと件数を PR 本文に書く。
2. 最新コミットの `CI result` が緑になったら Draft を外す。
3. マージは本人が行う（2026-12-16 の決定）。Claude はマージも自動マージの予約もしない。

積み重ねた PR は、下から順にマージする。下の PR が squash でマージされたら、上の PR へ main を通常の merge で取り込む。rebase と force push はしない。

## 検証成果物

| 成果物 | いつ付けるか | 形 |
|---|---|---|
| テスト結果 | すべての PR | コマンド、終了コード、テスト件数 |
| 操作の結果 | 画面・API・利用者の操作に関わる PR | `pnpm drive` の `summary.md` の表 |
| スクリーンショット | 画面を変える PR | 変更前と後 |
| 状態遷移図 | 状態や画面遷移を変える PR | Mermaid |

該当しない項目は「なし（理由）」と書く。証跡のファイルは Git に入れない（`.artifacts/` は無視設定済み）。
