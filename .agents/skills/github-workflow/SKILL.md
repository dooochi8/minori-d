---
name: github-workflow
description: minori-dのIssue・PR・CI・レビュー・マージをGitHubで扱う時に使う。
---

# GitHubのIssue・PR・CI・レビュー・マージ

最初に [リポジトリ規約](../../../AGENTS.md) と [GitHub手順](../../../docs/github.md) を読む。Issue の扱いは [Issue手順](../../../docs/issues.md)。対象はすべて `dooochi8/minori-d`。

クラウドセッションでは `gh pr` / `gh issue` が使えないので、`gh api repos/dooochi8/minori-d/…` の REST を使う。手元の端末では native `gh` に `--repo dooochi8/minori-d` を付ける。本文は UTF-8 のファイルに書いて渡す。

1. 同じ成果の Issue を確認する。なければ着手前に起票する。
2. 作業ブランチから Draft で PR を作る。本文は PR テンプレートの項目を埋め、`Refs #N` を書く。
3. 作った PR を読み戻し、番号・base・本文を確かめる。積み重ねる PR は、base を前の PR のブランチにする。
4. Draft のままレビューを受け、指摘を Low・Nit まで照合する。採用したものは同じブランチで直し、採らないものは理由を PR に残す。直した指摘は [指摘の台帳](../../../docs/harness/mistakes.md) に1行足す。同じ分類キーが2回目なら `mistake-to-rule` を使う。
5. 最後のコミットで `pnpm verify`（画面・API・利用者の操作を変えたら `pnpm drive` も）をやり直し、終了コードと件数をログから PR 本文に書く。記憶で書かない。
6. 最新コミットの `CI result` が緑になったら Draft を外し、本人にマージを頼む。Claude はマージしない。

書込の結果が不明なら、現在の PR・Issue を先に取得し、反映済みかを確かめる。盲目的に再試行しない。main への直接 push、force push、Issue の自動削除はしない。
