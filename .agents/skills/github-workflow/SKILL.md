---
name: github-workflow
description: minori-dのPR・CI・レビュー（thermosを含む）・マージをGitHubで扱う時に使う。実装イシューの起票と進捗はLinear（docs/linear.md）。
---

# GitHubのPR・CI・レビュー・マージ

最初に [リポジトリ規約](../../../AGENTS.md) と [GitHub手順](../../../docs/github.md) を読む。対象の PR はすべて `dooochi8/minori-d`。実装イシューの正本は Linear のプロジェクト `minori space` で、手順は [Linear手順](../../../docs/linear.md)。

クラウドセッションでは `gh pr` が使えないので、`gh api repos/dooochi8/minori-d/…` の REST を使う。手元の端末では native `gh` に `--repo dooochi8/minori-d` を付ける。本文は UTF-8 のファイルに書いて渡す。

1. Linear で同じ成果のイシューを確認する。なければ着手前に起票し、着手したら In Progress にする。
2. 作業ブランチから Draft で PR を作り、テンプレートの項目を埋める。受け入れ条件をすべて満たすときだけ、タイトルに `(HIRANO-123)` を書く。条件が残るときはタイトルに入れず、本文に `Part of HIRANO-123` と書く。
3. 作った PR を読み戻し、番号・base・本文を確かめる。積み重ねる PR は、base を前の PR のブランチにする。
4. Draft のまま、thermos と、`model` に `opus` を指定したサブエージェントのレビューを行う。認証・認可・外部入力・秘密情報に触れたら `security-review` も行う。詳しくは [GitHub手順のレビュー](../../../docs/github.md#レビュー)。
5. 指摘を Low・Nit まで照合する。採用したものは同じブランチで直し、採らないものは理由を PR に残す。直した指摘は [指摘の台帳](../../../docs/harness/mistakes.md) に1行足す。同じ分類キーが2回目なら `mistake-to-rule` を使う。
6. 最後のコミットで `pnpm verify`（画面・API・利用者の操作を変えたら `pnpm drive` も）をやり直し、終了コードと件数をログから PR 本文に書く。記憶で書かない。
7. Draft を外し、最新コミットの `CI result` が緑になったら squash でマージする。条件と止まる場合は [GitHub手順のマージ](../../../docs/github.md#マージ)。
8. マージ後に Linear のイシューの状態を読み戻し、結果を記録する。

書込の結果が不明なら、現在の PR・イシューを先に取得し、反映済みかを確かめる。盲目的に再試行しない。main への直接 push と force push はしない。イシューを自動化で削除しない。
